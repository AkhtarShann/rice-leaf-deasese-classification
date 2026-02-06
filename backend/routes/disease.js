import express from 'express';
const router = express.Router();
import multer from 'multer';
import path from 'path';
import {
  uploadAndDetect,
  getDiseaseHistory,
  getDiseaseById,
  deleteDisease,
} from '../controllers/diseaseController.js';
import { protect } from '../middleware/auth.js';

// Multer configuration for image upload
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'uploads/');
  },
  filename: function (req, file, cb) {
    cb(null, `${Date.now()}-${file.originalname}`);
  },
});

// File filter - only images allowed
const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (extname && mimetype) {
    return cb(null, true);
  } else {
    cb(new Error('Only .png, .jpg and .jpeg format allowed!'));
  }
};

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
  fileFilter: fileFilter,
});

// Routes
router.post('/upload', protect, upload.single('image'), uploadAndDetect);
router.get('/history', protect, getDiseaseHistory);
router.get('/:id', protect, getDiseaseById);
router.delete('/:id', protect, deleteDisease);

export default router;
