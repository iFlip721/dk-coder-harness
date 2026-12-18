/**
 * Authentication mode locales for English.
 */
export const en = {
  label: 'Authentication',
  options: {
    apiKey: 'API key',
    subscription: 'Subscription',
  },
  buttons: {
    signIn: 'Sign in with Claude',
    signOut: 'Sign out',
    cancel: 'Cancel',
    submit: 'Submit',
  },
  status: {
    signedIn: 'Signed in with your Claude subscription',
  },
  notices: {
    'env-key-shadows-subscription': 'An environment variable is set. You are being billed per token, not from your subscription.',
    'stored-key-shadows-subscription': 'A stored API key is set. You are being billed per token, not from your subscription.',
    'save-provider-first': 'Save the Anthropic provider first before signing in.',
    'flow-unavailable': 'The sign-in flow is not available.',
  },
  prompts: {
    signIn: 'Enter your sign-in code',
    confirm: 'Confirm sign-in',
  },
}

/**
 * Authentication mode locales for Chinese.
 */
export const zh = {
  label: '认证方式',
  options: {
    apiKey: 'API 密钥',
    subscription: '订阅',
  },
  buttons: {
    signIn: '使用 Claude 登录',
    signOut: '退出登录',
    cancel: '取消',
    submit: '提交',
  },
  status: {
    signedIn: '您已通过 Claude 订阅登录',
  },
  notices: {
    'env-key-shadows-subscription': '已设置环境变量。您正按使用量计费，而非订阅。',
    'stored-key-shadows-subscription': '已存储 API 密钥。您正按使用量计费，而非订阅。',
    'save-provider-first': '请先保存 Anthropic 提供商，然后才能登录。',
    'flow-unavailable': '登录流程不可用。',
    'prompts.signIn': '输入您的登录验证码',
    'prompts.confirm': '确认登录',
  },
}
