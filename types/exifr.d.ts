declare module 'exifr' {
  // Minimal typing to satisfy TS; library returns a generic object
  export function parse(input: any): Promise<Record<string, any> | undefined>;
}
