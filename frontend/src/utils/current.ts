/** The analysis last opened, so the analysis pages stay on the same recording. */
const KEY = "sightline.analysis";
export const currentId = () => localStorage.getItem(KEY);
export const setCurrentId = (id: string) => localStorage.setItem(KEY, id);
export const clearCurrentId = () => localStorage.removeItem(KEY);
