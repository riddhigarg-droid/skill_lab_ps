const path = require('path');
const fs = require('fs');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const MAX_FILE_SIZE_MB = Number(process.env.MAX_FILE_SIZE_MB) || 5;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['.log', '.txt']);
const ALLOWED_MIME_TYPES = new Set([
  'text/plain',
  'text/x-log',
  'application/octet-stream',
  '',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.log';
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `incident-${uniqueSuffix}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    const err = new Error('Unsupported file format. Only .log and .txt files are allowed.');
    err.statusCode = 400;
    return cb(err);
  }

  if (mime && !ALLOWED_MIME_TYPES.has(mime) && !mime.startsWith('text/')) {
    const err = new Error(`Unsupported MIME type "${mime}". Only plain text log files are allowed.`);
    err.statusCode = 400;
    return cb(err);
  }

  return cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
});

function uploadLogFile(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  return upload.single('logFile')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        err.message = `Uploaded file exceeds the ${MAX_FILE_SIZE_MB}MB size limit.`;
      }
      err.statusCode = 400;
    }
    return next(err);
  });
}

async function cleanupUploadedFile(file) {
  if (!file || !file.path) return;
  try {
    await fs.promises.unlink(file.path);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn(`Failed to clean up temp upload ${file.path}: ${err.message}`);
    }
  }
}

module.exports = {
  uploadLogFile,
  cleanupUploadedFile,
  MAX_FILE_SIZE_BYTES,
  ALLOWED_EXTENSIONS,
};
