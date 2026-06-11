import { Router } from 'express';
import { AuthController } from '../controllers/AuthController.mock';
import { authenticateToken } from '../middlewares/auth.mock';

const router = Router();

router.post('/send-verify-code', AuthController.sendVerifyCode);
router.post('/register', AuthController.register);
router.post('/login', AuthController.login);
router.get('/me', authenticateToken, AuthController.getMe);

export default router;
