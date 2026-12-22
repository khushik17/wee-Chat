const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

// Profile pictures are either full URLs (e.g. from Clerk) or paths on our backend ("/uploads/...").
export const resolveImageUrl = (path) => {
  if (!path) return '';
  return /^(https?:|data:|blob:)/.test(path) ? path : `${API_URL}${path}`;
};

export default API_URL;
