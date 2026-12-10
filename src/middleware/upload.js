const path = require('path');
const fs = require('fs');
const multer = require('multer');
const ApiError = require('../utils/ApiError');
const { detect, hasDoubleExtension } = require('../utils/imageSignature');

const uploadDir = path.join(__dirname, '..', '..', 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

/**
 * The extension is derived from the *verified* MIME type, never from the client's
 * filename. A file called "evil.html" declared as image/png is therefore stored as
 * item-<ts>.png and can never be served as text/html on our own origin.
 */
const EXTENSION = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

// The file is held in memory first so its signature can be checked before anything is
// written to disk. A rejected upload therefore leaves no file behind.
const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (hasDoubleExtension(file.originalname)) {
      return cb(new ApiError(400, 'That filename is not allowed. Rename the file and try again.'));
    }
    if (!EXTENSION[file.mimetype]) {
      return cb(new ApiError(400, 'Only JPG, PNG, WEBP or GIF images are allowed'));
    }
    cb(null, true);
  },
});

/**
 * Verifies the magic bytes, then writes the file under a name we choose.
 * Runs after multer, so req.file.buffer is the uploaded bytes.
 */
function verifyAndStore(req, res, next) {
  if (!req.file) return next();

  if (!req.file.buffer || req.file.buffer.length === 0) {
    return next(new ApiError(400, 'That file is empty'));
  }

  const kind = detect(req.file.buffer);
  if (!kind) {
    return next(new ApiError(400, 'That file is not a JPEG, PNG, WEBP or GIF image'));
  }

  const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
  const filename = `item-${unique}${kind.ext}`;

  const target = path.join(uploadDir, filename);
  fs.writeFile(target, req.file.buffer, (err) => {
    if (err) return next(err);
    req.file.filename = filename;
    req.file.path = target;
    req.file.mimetype = kind.type;
    next();
  });
}

upload.verifyAndStore = verifyAndStore;

/**
 * Mounted right after upload.single(). If the request ends in a 4xx (validation
 * failed, wrong owner, ...) the file that multer already wrote is deleted, so
 * rejected submissions cannot fill the disk with unreferenced images.
 */
function cleanupOnFailure(req, res, next) {
  if (!req.file) return next();
  res.on('finish', () => {
    if (res.statusCode >= 400) fs.promises.unlink(req.file.path).catch(() => {});
  });
  next();
}

module.exports = upload;
module.exports.EXTENSION = EXTENSION;
module.exports.cleanupOnFailure = cleanupOnFailure;
