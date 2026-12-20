import { findTransformMatches, type FindOptions } from './precisionTransform'

self.onmessage = ({ data }: MessageEvent<{ markdown: string; options: FindOptions }>) => {
  self.postMessage(findTransformMatches(data.markdown, data.options))
}
