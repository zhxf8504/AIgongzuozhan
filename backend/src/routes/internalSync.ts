import express from 'express';
const router = express.Router();
router.post('/sync', (_req, res) => res.json({ success: true }));
export default router;
