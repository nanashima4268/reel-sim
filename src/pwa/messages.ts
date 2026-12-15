/** what a page asks of the service worker */
export type ToWorker =
  /** let the waiting version take over now */
  | { type: 'switch' }
  /** the same, unless another window plays; answers true or false on the port */
  | { type: 'switch-if-alone' }
  /** fetch all the music that is not kept yet */
  | { type: 'keep-music' };
