export const portals = {
  '/': { path: '/', role: 'pemesan' },
  '/admin': { path: '/admin', role: 'admin' },
  '/driver': { path: '/driver', role: 'kurir' }
};

export const passwordPolicy = { minLength: 8, maxLength: 16, existingMaxLength: 128 };
