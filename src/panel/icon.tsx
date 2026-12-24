import { Box, Image } from 'orca'

/** A plugin image `px` wide: Orca's smallest Image is 48px, but it never grows past its box. */
export function Icon({ src, alt = '', px }: { src: string; alt?: string; px: number }) {
  return (
    <Box width={px} minWidth={px} shrink={false}>
      <Image src={src} alt={alt} size="xs" />
    </Box>
  )
}
