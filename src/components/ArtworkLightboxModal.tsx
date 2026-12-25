import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface ArtworkPanelItem {
  src: string;
  mimeType: string;
  label: string;
}

interface ArtworkLightboxModalProps {
  src: string;
  mimeType: string;
  fileName: string;
  productName: string;
  panels?: ArtworkPanelItem[];
  initialPanelIndex?: number;
  onClose: () => void;
}

const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

export const ArtworkLightboxModal: React.FC<ArtworkLightboxModalProps> = ({
  src,
  mimeType,
  fileName,
  productName,
  panels,
  initialPanelIndex = 0,
  onClose,
}) => {
  const effectivePanels: ArtworkPanelItem[] =
    panels && panels.length > 0
      ? panels
      : [{ src, mimeType, label: fileName || 'Panel 1' }];

  const [panelIdx, setPanelIdx] = useState<number>(
    Math.min(Math.max(0, initialPanelIndex), effectivePanels.length - 1)
  );
  const currentPanel = effectivePanels[panelIdx] || effectivePanels[0];
  const isPdf = currentPanel.mimeType === 'application/pdf';
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const switchPanel = (nextIdx: number) => {
    setPanelIdx(nextIdx);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleZoomIn = () => {
    setZoom((z) => {
      const next = ZOOM_STEPS.find((step) => step > z);
      return next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    });
  };

  const handleZoomOut = () => {
    setZoom((z) => {
      const prev = [...ZOOM_STEPS].reverse().find((step) => step < z);
      const nextZoom = prev ?? ZOOM_STEPS[0];
      if (nextZoom === 1) setOffset({ x: 0, y: 0 });
      return nextZoom;
    });
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (effectivePanels.length > 1 && e.key === 'ArrowLeft') {
        e.preventDefault();
        switchPanel((panelIdx - 1 + effectivePanels.length) % effectivePanels.length);
      } else if (effectivePanels.length > 1 && e.key === 'ArrowRight') {
        e.preventDefault();
        switchPanel((panelIdx + 1) % effectivePanels.length);
      } else if (!isPdf && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        handleZoomIn();
      } else if (!isPdf && e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (!isPdf && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        setRotation((rot) => (rot + 90) % 360);
      } else if (!isPdf && e.key === '0') {
        e.preventDefault();
        handleReset();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isPdf, onClose, panelIdx, effectivePanels.length]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPdf || zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    setDragOrigin({ x: e.clientX - offset.x, y: e.clientY - offset.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setOffset({
      x: e.clientX - dragOrigin.x,
      y: e.clientY - dragOrigin.y,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isPdf) return;
    e.preventDefault();
    if (e.deltaY < 0) {
      handleZoomIn();
    } else {
      handleZoomOut();
    }
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-[#06100C]/95 backdrop-blur-sm no-print modal-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect label artwork for ${productName}`}
    >
      {/* Top Inspection Control Bar */}
      <div className="px-4 sm:px-6 py-3.5 bg-[#081410] border-b border-[#1F382E] flex flex-wrap items-center justify-between gap-4 text-[#F2EFE8] shrink-0">
        <div className="min-w-0">
          <p className="font-gazette type-heading font-medium text-[#F2EFE8] truncate">
            {productName}
          </p>
          <p className="type-sm text-[#8EA69B] truncate">
            {effectivePanels.length > 1
              ? `Panel ${panelIdx + 1} of ${effectivePanels.length} · ${currentPanel.label}`
              : fileName || 'Submitted label artwork'}
            {!isPdf && ' · Scroll or use +/- to zoom · Drag to pan · Press R to rotate'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {effectivePanels.length > 1 && (
            <div className="inline-flex items-center rounded-lg bg-[#0E1E18] border border-[#1F382E] p-1">
              <button
                type="button"
                onClick={() => switchPanel((panelIdx - 1 + effectivePanels.length) % effectivePanels.length)}
                aria-label="Previous panel"
                className="p-1.5 rounded-md text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 type-sm tabular-nums text-[#F2EFE8]">
                {panelIdx + 1}/{effectivePanels.length}
              </span>
              <button
                type="button"
                onClick={() => switchPanel((panelIdx + 1) % effectivePanels.length)}
                aria-label="Next panel"
                className="p-1.5 rounded-md text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
          {!isPdf ? (
            <>
              <div className="inline-flex items-center rounded-lg bg-[#0E1E18] border border-[#1F382E] p-1">
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={zoom <= ZOOM_STEPS[0]}
                  aria-label="Zoom out"
                  title="Zoom out (-)"
                  className="p-1.5 rounded-md text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="px-2.5 type-sm tabular-nums text-[#F2EFE8] min-w-[54px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                  aria-label="Zoom in"
                  title="Zoom in (+)"
                  className="p-1.5 rounded-md text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setRotation((rot) => (rot + 90) % 360)}
                title="Rotate 90 degrees clockwise (R)"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1E18] border border-[#1F382E] hover:border-[#2F5244] type-sm font-medium text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
              >
                <RotateCw className="w-4 h-4" />
                <span className="hidden sm:inline">Rotate</span>
              </button>

              {(zoom !== 1 || rotation !== 0) && (
                <button
                  type="button"
                  onClick={handleReset}
                  title="Reset view (0)"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1E18] border border-[#1F382E] hover:border-[#2F5244] type-sm font-medium text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
              )}
            </>
          ) : (
            <a
              href={currentPanel.src}
              download={fileName || 'label-artwork.pdf'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E1E18] border border-[#1F382E] hover:border-[#2F5244] type-sm font-medium text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Download PDF</span>
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close artwork viewer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F2EFE8] text-[#081410] hover:bg-white type-sm font-semibold transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Inspection Canvas */}
      <div
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className={`flex-1 overflow-hidden flex items-center justify-center p-4 sm:p-8 select-none ${
          !isPdf && zoom > 1
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : 'cursor-default'
        }`}
      >
        {isPdf ? (
          <iframe
            src={currentPanel.src}
            title={`PDF label proof for ${productName}`}
            className="w-full max-w-5xl h-full rounded-xl bg-white border border-[#1F382E]"
          />
        ) : (
          <img
            src={currentPanel.src}
            alt={`Zoomed label artwork for ${productName}`}
            referrerPolicy="no-referrer"
            draggable={false}
            onDoubleClick={() => {
              if (zoom === 1) {
                setZoom(2);
              } else {
                handleReset();
              }
            }}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom}) rotate(${rotation}deg)`,
            }}
            className="max-h-[82vh] max-w-[92vw] object-contain rounded-lg border border-[#1F382E]/80 shadow-2xl transition-transform duration-150 ease-[var(--ease-snappy)]"
          />
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
