/** What a designer calls each template, in the app's own screens: its
 *  working name up to the dash. */
export const templateLabel = (id: string, name = '') => name.split(' — ')[0] ?? id;
