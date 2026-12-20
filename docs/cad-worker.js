import { parseCAD } from './cad.js';

self.onmessage = ({ data }) => {
  try {
    const mesh = parseCAD(data.buffer, data.name);
    const transfers = [mesh.positions.buffer];
    if (mesh.colors) transfers.push(mesh.colors.buffer);
    self.postMessage(mesh, transfers);
  } catch (error) {
    self.postMessage({ error: error.message || 'Could not read the mesh.' });
  }
};
