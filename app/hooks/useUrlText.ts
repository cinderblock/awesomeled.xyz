import { useState } from 'react';

/**
 * Text for a search box whose query also lives in the URL. Typing shows at
 * once and the URL follows after a pause, so the box keeps its own copy: it
 * takes the URL's when that changes from outside (back button, a link), but
 * not when the URL catches up with the box, because more may have been typed
 * since. Call `sent` with the query each time the box writes it to the URL.
 */
export function useUrlText(
  urlText: string
): [text: string, setText: (text: string) => void, sent: (query: string) => void] {
  const [text, setText] = useState(urlText);
  const [seen, setSeen] = useState(urlText);
  const [sentText, setSentText] = useState<string | null>(null);
  if (seen !== urlText) {
    setSeen(urlText);
    setSentText(null);
    if (sentText !== urlText) setText(urlText);
  }
  return [text, setText, setSentText];
}
