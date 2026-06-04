import { registerAs } from '@nestjs/config';
import { parseInteger, trimEnv } from './env.util';

export default registerAs('auth', () => {
  const accessExpiresIn = trimEnv(process.env.ACCESS_TOKEN_EXPIRES_IN, '1h');
  const refreshExpiresIn = trimEnv(process.env.REFRESH_TOKEN_EXPIRES_IN, '30d');

  return {
    jwt: {
      // Secret access token dùng cho guard và JwtModule mặc định.
      accessSecret: trimEnv(process.env.JWT_SECRET),

      // Refresh secret tách riêng; fallback JWT_SECRET để tương thích dữ liệu cũ.
      refreshSecret: trimEnv(
        process.env.JWT_REFRESH_SECRET,
        trimEnv(process.env.JWT_SECRET),
      ),
      accessExpiresIn,
      refreshExpiresIn,

      // Admin có thời hạn riêng; fallback sang user token nếu chưa cấu hình.
      adminAccessExpiresIn: trimEnv(
        process.env.ADMIN_ACCESS_TOKEN_EXPIRES_IN,
        accessExpiresIn || '15m',
      ),
      adminRefreshExpiresIn: trimEnv(
        process.env.ADMIN_REFRESH_TOKEN_EXPIRES_IN,
        refreshExpiresIn || '7d',
      ),
    },
    bcrypt: {
      // Số vòng hash dùng chung cho mật khẩu và refresh token hash.
      saltRounds: parseInteger(process.env.BCRYPT_SALT_ROUNDS, 10),
    },
    zalo: {
      // Secret dùng khi đổi phone token sang số điện thoại qua Zalo API.
      appSecret: trimEnv(process.env.ZALO_APP_SECRET),
    },
    social: {
      // Client id/secret dùng để xác thực token từ các social provider.
      googleClientId: trimEnv(process.env.GOOGLE_CLIENT_ID),
      facebookAppId: trimEnv(process.env.FACEBOOK_APP_ID),
      facebookAppSecret: trimEnv(process.env.FACEBOOK_APP_SECRET),
      appleClientId: trimEnv(process.env.APPLE_CLIENT_ID),
    },
  };
});
