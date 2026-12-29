import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ExternalLink,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ComplianceIssue } from '../../shared/types.ts';
import { usePdfPreviewImage } from '../utils/pdfRender.ts';

export interface ArtworkPanelItem {
  src: string;
  mimeType: string;
  label: string;
  panelIndex?: number;
}

export interface IndexedLightboxIssue {
  issue: ComplianceIssue;
  originalIndex: number;
}

interface ArtworkLightboxModalProps {
  src: string;
  mimeType: string;
  fileName: string;
  productName: string;
  panels?: ArtworkPanelItem[];
  initialPanelIndex?: number;
  issues?: IndexedLightboxIssue[];
  initialShowPins?: boolean;
  activeIssueId?: string | null;
  onSelectIssue?: (issueId: string | null) => void;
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
  issues = [],
  initialShowPins = true,
  activeIssueId = null,
  onSelectIssue,
  onClose,
}) => {
  const effectivePanels: ArtworkPanelItem[] =
    panels && panels.length > 0
      ? panels
      : [{ src, mimeType, label: fileName || 'Panel 1', panelIndex: 0 }];

  const [panelIdx, setPanelIdx] = useState<number>(
    Math.min(Math.max(0, initialPanelIndex), effectivePanels.length - 1)
  );
  const currentPanel = effectivePanels[panelIdx] || effectivePanels[0];
  const currentPanelNumber = currentPanel.panelIndex ?? panelIdx;
  const isRawPdf = currentPanel.mimeType === 'application/pdf';
  const { resolvedImageUrl: displayImageUrl, isPdfRendering } = usePdfPreviewImage(
    currentPanel.src,
    currentPanel.mimeType
  );
  const isInteractiveImage = Boolean(displayImageUrl);

  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showPins, setShowPins] = useState<boolean>(initialShowPins);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(activeIssueId);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const panelIssues = useMemo(
    () =>
      issues.filter(
        ({ issue }) =>
          Array.isArray(issue.box_2d) &&
          issue.box_2d.length === 4 &&
          (issue.panel_index ?? 0) === currentPanelNumber
      ),
    [issues, currentPanelNumber]
  );

  const selectedIssueEntry = useMemo(
    () => panelIssues.find(({ issue }) => issue.id === selectedIssueId) || null,
    [panelIssues, selectedIssueId]
  );

  const handleSelectIssue = (issueId: string | null) => {
    setSelectedIssueId(issueId);
    onSelectIssue?.(issueId);
  };

  /**
   * Softly clamps pan offset so zoomed artwork stays reachable inside the
   * inspection viewport while allowing full corner inspection (even when rotated).
   */
  const clampOffset = useCallback(
    (nextX: number, nextY: number, nextZoom: number, nextRot: number): { x: number; y: number } => {
      if (nextZoom <= 1) return { x: 0, y: 0 };
      const canvasEl = canvasRef.current;
      const imgEl = imgRef.current;
      if (!canvasEl || !imgEl) {
        const fallback = 420 * (nextZoom - 1);
        return {
          x: Math.max(-fallback, Math.min(fallback, nextX)),
          y: Math.max(-fallback, Math.min(fallback, nextY)),
        };
      }

      const vw = canvasEl.clientWidth;
      const vh = canvasEl.clientHeight;
      const baseW = imgEl.offsetWidth || vw * 0.6;
      const baseH = imgEl.offsetHeight || vh * 0.6;
      const isQuarterTurn = nextRot % 180 !== 0;
      const scaledW = (isQuarterTurn ? baseH : baseW) * nextZoom;
      const scaledH = (isQuarterTurn ? baseW : baseH) * nextZoom;

      const maxX = Math.max(80, (scaledW - vw) / 2 + 120);
      const maxY = Math.max(80, (scaledH - vh) / 2 + 120);

      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    []
  );

  /**
   * Zooms anchored smoothly around a specific viewport point (cursor position)
   * or around the center if no pointer coordinates are provided.
   */
  const zoomToLevel = useCallback(
    (targetZoom: number, clientX?: number, clientY?: number) => {
      const clampedZoom = Math.max(
        ZOOM_STEPS[0],
        Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], targetZoom)
      );
      setZoom((prevZoom) => {
        if (clampedZoom === prevZoom) return prevZoom;
        if (clampedZoom <= 1) {
          setOffset({ x: 0, y: 0 });
          return 1;
        }
        const canvasEl = canvasRef.current;
        if (canvasEl && typeof clientX === 'number' && typeof clientY === 'number') {
          const rect = canvasEl.getBoundingClientRect();
          const cx = clientX - (rect.left + rect.width / 2);
          const cy = clientY - (rect.top + rect.height / 2);
          const ratio = clampedZoom / prevZoom;
          setOffset((prev) =>
            clampOffset(
              cx - (cx - prev.x) * ratio,
              cy - (cy - prev.y) * ratio,
              clampedZoom,
              rotation
            )
          );
        } else {
          setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom, rotation));
        }
        return clampedZoom;
      });
    },
    [clampOffset, rotation]
  );

  const switchPanel = (nextIdx: number) => {
    setPanelIdx(nextIdx);
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleZoomIn = (clientX?: number, clientY?: number) => {
    const next = ZOOM_STEPS.find((step) => step > zoom) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    zoomToLevel(next, clientX, clientY);
  };

  const handleZoomOut = (clientX?: number, clientY?: number) => {
    const prev = [...ZOOM_STEPS].reverse().find((step) => step < zoom) ?? ZOOM_STEPS[0];
    zoomToLevel(prev, clientX, clientY);
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleRotate = () => {
    setRotation((rot) => {
      const nextRot = (rot + 90) % 360;
      setOffset((prev) => clampOffset(prev.x, prev.y, zoom, nextRot));
      return nextRot;
    });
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
      } else if (isInteractiveImage && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        handleZoomIn();
      } else if (isInteractiveImage && e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (isInteractiveImage && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        handleRotate();
      } else if (isInteractiveImage && panelIssues.length > 0 && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        setShowPins((v) => !v);
      } else if (isInteractiveImage && e.key === '0') {
        e.preventDefault();
        handleReset();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isInteractiveImage, onClose, panelIdx, effectivePanels.length, panelIssues.length, zoom, rotation]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractiveImage || zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    setDragOrigin({ x: e.clientX - offset.x, y: e.clientY - offset.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setOffset(
      clampOffset(e.clientX - dragOrigin.x, e.clientY - dragOrigin.y, zoom, rotation)
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isInteractiveImage) return;
    e.preventDefault();
    if (e.deltaY < 0) {
      handleZoomIn(e.clientX, e.clientY);
    } else {
      handleZoomOut(e.clientX, e.clientY);
    }
  };

  const badgeCounterScale = 1 / Math.sqrt(zoom);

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
            {isInteractiveImage &&
              ` · Scroll or double-click to zoom to cursor · Drag to pan · R to rotate${
                panelIssues.length > 0 ? ' · P to toggle pins' : ''
              }`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {effectivePanels.length > 1 && (
            <div className="inline-flex items-center rounded-lg bg-[#0E1E18] border border-[#1F382E] p-1">
              <button
                type="button"
                onClick={() => switchPanel((panelIdx - 1 + effectivePanels.length) % effectivePanels.length)}
                aria-label="Previous panel"
                className="p-1.5 rounded-md text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors cursor-pointer"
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
                className="p-1.5 rounded-md text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {isInteractiveImage && (
            <>
              {panelIssues.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPins((v) => !v)}
                  aria-pressed={showPins}
                  title={showPins ? 'Hide issue pinpoint highlights (P)' : 'Show issue pinpoint highlights (P)'}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border type-sm font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7] ${
                    showPins
                      ? 'bg-[#D95D1E]/22 border-[#D95D1E]/65 text-[#FBD0B8] hover:bg-[#D95D1E]/30'
                      : 'bg-[#0E1E18] border-[#1F382E] text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921]'
                  }`}
                >
                  <Crosshair className="w-4 h-4" />
                  <span>Pins ({panelIssues.length})</span>
                </button>
              )}

              <div className="inline-flex items-center rounded-lg bg-[#0E1E18] border border-[#1F382E] p-1">
                <button
                  type="button"
                  onClick={() => handleZoomOut()}
                  disabled={zoom <= ZOOM_STEPS[0]}
                  aria-label="Zoom out"
                  title="Zoom out (-)"
                  className="p-1.5 rounded-md text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="px-2.5 type-sm tabular-nums text-[#F2EFE8] min-w-[54px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => handleZoomIn()}
                  disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                  aria-label="Zoom in"
                  title="Zoom in (+)"
                  className="p-1.5 rounded-md text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleRotate}
                title="Rotate 90 degrees clockwise (R)"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1E18] border border-[#1F382E] hover:border-[#2F5244] type-sm font-medium text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
              >
                <RotateCw className="w-4 h-4" />
                <span className="hidden sm:inline">Rotate</span>
              </button>

              {(zoom !== 1 || rotation !== 0) && (
                <button
                  type="button"
                  onClick={handleReset}
                  title="Reset view (0)"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E1E18] border border-[#1F382E] hover:border-[#2F5244] type-sm font-medium text-[#C6D4CD] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
              )}
            </>
          )}

          {isRawPdf && (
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F2EFE8] text-[#081410] hover:bg-white type-sm font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7]"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Inspection Canvas */}
      <div
        ref={canvasRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className={`relative flex-1 overflow-hidden flex items-center justify-center p-4 sm:p-8 select-none ${
          isInteractiveImage && zoom > 1
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : 'cursor-default'
        }`}
      >
        {isPdfRendering ? (
          <div className="text-[#C6D4CD] type-body animate-pulse">
            Rendering high-resolution PDF proof…
          </div>
        ) : !displayImageUrl && isRawPdf ? (
          <iframe
            src={currentPanel.src}
            title={`PDF label proof for ${productName}`}
            className="w-full max-w-5xl h-full rounded-xl bg-white border border-[#1F382E]"
          />
        ) : displayImageUrl ? (
          <div
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom}) rotate(${rotation}deg)`,
            }}
            className={`relative inline-block leading-none ${
              isDragging ? '' : 'transition-transform duration-150 ease-[var(--ease-snappy)]'
            }`}
          >
            <img
              ref={imgRef}
              src={displayImageUrl}
              alt={`Zoomed label artwork for ${productName}`}
              referrerPolicy="no-referrer"
              draggable={false}
              onDoubleClick={(e) => {
                if (zoom === 1) {
                  zoomToLevel(2, e.clientX, e.clientY);
                } else {
                  handleReset();
                }
              }}
              className="block max-h-[80vh] max-w-[92vw] object-contain rounded-lg border border-[#1F382E]/80 shadow-2xl"
            />

            {/* Pixel-Locked Pinpoint Highlights (zoom, pan, and rotate with the artwork) */}
            {showPins &&
              panelIssues.map(({ issue, originalIndex }) => {
                const [ymin, xmin, ymax, xmax] = issue.box_2d!;
                const isSelected = selectedIssueId === issue.id;
                const pinNum = String(originalIndex + 1).padStart(2, '0');
                return (
                  <button
                    key={issue.id}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectIssue(isSelected ? null : issue.id);
                    }}
                    title={`Finding ${pinNum} (${issue.regulation_cited}): ${issue.description}`}
                    style={{
                      top: `${ymin / 10}%`,
                      left: `${xmin / 10}%`,
                      height: `${Math.max(4, (ymax - ymin) / 10)}%`,
                      width: `${Math.max(4, (xmax - xmin) / 10)}%`,
                      borderWidth: `${Math.max(1, 2 / Math.sqrt(zoom))}px`,
                    }}
                    className={`absolute rounded-md transition-colors duration-150 cursor-pointer ${
                      isSelected
                        ? 'border-[#D95D1E] bg-[#D95D1E]/22 ring-2 ring-[#D95D1E]/65 pinpoint-active-pulse z-20'
                        : 'border-[#D95D1E]/85 bg-[#D95D1E]/10 hover:bg-[#D95D1E]/20 z-10'
                    }`}
                  >
                    <span
                      style={{
                        transform: `scale(${badgeCounterScale}) rotate(${-rotation}deg)`,
                        transformOrigin: 'top left',
                      }}
                      className="absolute -top-3 -left-2.5 px-1.5 py-0.5 rounded-full bg-[#D95D1E] text-white text-[11px] font-bold leading-none shadow-md"
                    >
                      {pinNum}
                    </span>
                  </button>
                );
              })}
          </div>
        ) : null}

        {/* Selected Finding Inspector Pill inside Lightbox */}
        {isInteractiveImage && showPins && selectedIssueEntry && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-4 inset-x-4 sm:inset-x-auto sm:max-w-2xl z-30 mx-auto rounded-2xl bg-[#081410]/95 border border-[#2A4B3D] px-4 py-3.5 text-[#F2EFE8] shadow-2xl backdrop-blur-md flex items-start gap-3.5"
          >
            <span className="px-2 py-0.5 rounded-full bg-[#D95D1E] text-white text-[12px] font-bold tabular-nums shrink-0 mt-0.5">
              {String(selectedIssueEntry.originalIndex + 1).padStart(2, '0')}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className="font-semibold text-[#FBD0B8]">
                  {selectedIssueEntry.issue.severity}
                </span>
                <span className="text-[#567367]" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold text-[#8EE0B7]">
                  {selectedIssueEntry.issue.regulation_cited}
                </span>
              </div>
              <p className="mt-1 text-[13.5px] leading-snug text-[#E8F1EC]">
                {selectedIssueEntry.issue.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSelectIssue(null)}
              aria-label="Dismiss finding details"
              className="p-1.5 rounded-lg text-[#8EA69B] hover:text-[#F2EFE8] hover:bg-[#142921] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
