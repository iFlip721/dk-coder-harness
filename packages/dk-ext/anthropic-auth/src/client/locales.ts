/** `dkAnthropicAuth` namespace dictionaries for the Anthropic authentication field. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'dkAnthropicAuth'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'label': '认证方式',
  'option.apiKey': 'API 密钥',
  'option.subscription': 'Claude 订阅',
  'action.signIn': '使用 Claude 登录',
  'action.signOut': '退出登录',
  'action.cancel': '取消',
  'action.submit': '提交',
  'status.signedIn': '已通过 Claude 订阅登录。',
  'status.waiting': '正在等待登录完成…',
  'notice.openPage': '打开登录页面',
  'notice.code': '验证码：{code}',
  'result.cancelled': '已取消登录。',
  'result.failed': '登录失败：{message}',
  'result.unreachable': '请求未能送达主机，请重试。',
  'warning.envKey': '环境变量中设置了 ANTHROPIC_API_KEY，请求会使用该 API 密钥并按用量计费，而不是使用订阅。',
  'warning.storedKey': '已存储的 Anthropic API 密钥优先于订阅。移除该密钥后才会使用订阅。',
  'warning.flowUnavailable': '此主机不提供订阅登录。',
}

/** Keys of the `dkAnthropicAuth` namespace. */
export type AnthropicAuthKey = keyof typeof zh

/** English dictionary. */
export const en = {
  'label': 'Authentication',
  'option.apiKey': 'API key',
  'option.subscription': 'Claude subscription',
  'action.signIn': 'Sign in with Claude',
  'action.signOut': 'Sign out',
  'action.cancel': 'Cancel',
  'action.submit': 'Submit',
  'status.signedIn': 'Signed in with your Claude subscription.',
  'status.waiting': 'Waiting for sign-in to finish…',
  'notice.openPage': 'Open sign-in page',
  'notice.code': 'Code: {code}',
  'result.cancelled': 'Sign-in cancelled.',
  'result.failed': 'Sign-in failed: {message}',
  'result.unreachable': 'The request did not reach the Host. Try again.',
  'warning.envKey': 'ANTHROPIC_API_KEY is set in the environment, so requests use that API key and are billed per token, not by your subscription.',
  'warning.storedKey': 'A stored Anthropic API key takes precedence over your subscription. Remove it to use the subscription.',
  'warning.flowUnavailable': 'Subscription sign-in is not available on this Host.',
} satisfies Record<AnthropicAuthKey, string>
