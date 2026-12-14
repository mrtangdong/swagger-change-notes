import antfu from '@antfu/eslint-config'

export default antfu({
  // 你的项目是 Vue3 单文件组件,没有 JSX
  vue: true,

  javascript: true,
  // 纯 JS 项目,没用 TypeScript
  typescript: false,

  // 自定义规则覆盖
  rules: {
    // 允许顶层使用 const fn = () => {} 箭头函数写法
    'antfu/top-level-function': 'off',
    'style/top-level-function': 'off',
  },

  formatters: {
    css: true, // 启用 CSS/Less 2空格缩进与格式化
    html: true,
  },

  // 忽略不需要检查的目录
  ignores: [
    'dist',
    'node_modules',
    'public',
    'src-tauri',
    '**/*.min.js',
    '.vscode',
  ],
})
