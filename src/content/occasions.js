// The occasions list as shown everywhere: the bundled copy (src/data/occasions.js) with the
// dashboard's corrections merged over it (content kind 'occasions', src/content/remoteContent.js).
import { OCCASIONS } from '../data/occasions.js';
import { useRemoteContent, mergeContent, readCachedContent, loadRemoteContent } from './remoteContent.js';

/** React: the merged list (bundled at once, then the server's version). */
export const useOccasions = () => useRemoteContent('occasions', OCCASIONS);

/** Outside React (the app's notification plan): the bundled list + the copy kept from the last answer. */
export const occasionsNow = () => mergeContent(OCCASIONS, readCachedContent('occasions'));

/** Fetch the dashboard's corrections in the background (kept for the next occasionsNow()). */
export const refreshOccasions = () => loadRemoteContent('occasions');
