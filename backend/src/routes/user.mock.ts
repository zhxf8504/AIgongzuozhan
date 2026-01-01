import { Router } from 'express';
import { UserController } from '../controllers/UserController.mock';
import { authenticateToken, requireActiveAccount } from '../middlewares/auth.mock';

const router = Router();

router.use(authenticateToken);
router.use(requireActiveAccount);

router.get('/profile', UserController.getProfile);
router.post('/change-password', UserController.changePassword);

export default router;
