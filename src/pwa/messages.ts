/** what a page asks of the service worker */
export type ToWorker =
  /** let the waiting version take over now */
  | { type: 'switch' }
  /** the same, unless another window plays; answers true or false on the port */
  | { type: 'switch-if-alone' }
  /** fetch the music and the photographs that are not kept yet */
  | { type: 'keep-large' };
