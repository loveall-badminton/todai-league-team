-- レート制限は Workers Rate Limiting バインディング(AUTH_RATE_LIMITER)に移行した。中身は使い捨てのカウンタのみ。
DROP TABLE `rate_limits`;