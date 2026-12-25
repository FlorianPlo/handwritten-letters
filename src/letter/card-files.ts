/** Takes the place of ../card-files in a letter saved as a file: only the one picture that letter uses, as a data: URL. */
export const files: Record<string, string> = JSON.parse(document.getElementById('art')?.textContent || '{}');
