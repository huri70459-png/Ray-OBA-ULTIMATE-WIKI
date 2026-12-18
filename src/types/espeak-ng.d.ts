declare module 'espeak-ng' {
  const createEspeakNg: (options?: {
    arguments?: string[]
    print?: (text: string) => void
    printErr?: (text: string) => void
  }) => Promise<{ FS: { readFile: (path: string) => Uint8Array; unlink: (path: string) => void } }>
  export default createEspeakNg
}
