declare module 'better-sqlite3' {
  export interface RunResult {
    changes: number;
    lastInsertRowid: number | bigint;
  }

  export interface Statement<BindParameters extends unknown[] = unknown[]> {
    run(...params: BindParameters): RunResult;
    get<T = Record<string, unknown>>(...params: BindParameters): T | undefined;
    all<T = Record<string, unknown>>(...params: BindParameters): T[];
  }

  export interface Database {
    pragma(source: string, options?: { simple?: boolean }): unknown;
    exec(source: string): this;
    prepare<BindParameters extends unknown[] = unknown[]>(source: string): Statement<BindParameters>;
    transaction<T extends (...args: never[]) => unknown>(fn: T): T;
    close(): this;
  }

  interface DatabaseConstructor {
    new (filename?: string, options?: { readonly?: boolean; fileMustExist?: boolean }): Database;
  }

  const Database: DatabaseConstructor;
  export default Database;
}
