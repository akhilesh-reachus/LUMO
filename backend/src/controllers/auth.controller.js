import {
  changeUserPassword,
  getAuthenticatedProfile,
  loginUser,
} from '../services/auth.service.js';

export async function loginController(req, res) {
  const result = await loginUser(req.validated.body);
  res.status(200).json({
    success: true,
    data: result,
  });
}

export async function getMeController(req, res) {
  const user = await getAuthenticatedProfile(req.user.id);
  res.status(200).json({
    success: true,
    data: { user },
  });
}

export async function changePasswordController(req, res) {
  const result = await changeUserPassword({
    userId: req.user.id,
    ...req.validated.body,
  });
  res.status(200).json({
    success: true,
    data: result,
  });
}
