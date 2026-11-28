// Where stored photos are served. Kept free of imports so any module
// (including core/shared.ts) can build these links.
export const userPhotoPath = (id: string) => `/api/users/${encodeURIComponent(id)}/photo`;

export const teamPhotoPath = (id: string) => `/api/team/${encodeURIComponent(id)}/photo`;
