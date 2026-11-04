const multer = require('multer');

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Kept in memory (max 5 MB), validated, then stored in GridFS - nothing touches the local disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (req, file, cb) => {
    if (TYPES.includes(file.mimetype)) return cb(null, true);
    const err = new Error('Only JPG, PNG or WEBP images are allowed');
    err.status = 400;
    cb(err);
  },
});

// The browser-supplied MIME type can be faked; check the actual file signature.
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

module.exports = { upload, sniff };
