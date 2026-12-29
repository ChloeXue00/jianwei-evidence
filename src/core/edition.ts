/** The self-contained edition embeds the exact, hashed public catalog. */
export const packedCatalog =
  typeof document === 'undefined' ? null : document.getElementById('packed-evidence')
export const portable = packedCatalog !== null
export const webHome = 'https://chloexue00.github.io/jianwei-evidence/'
