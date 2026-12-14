import recessConfig from 'stylelint-config-recess-order'

const propertyGroups = recessConfig.rules['order/properties-order'].map(group => ({
  ...group,
  emptyLineBefore: 'never',
}))

export default {
  extends: [
    'stylelint-config-standard-less',
    'stylelint-config-recommended-vue',
  ],
  plugins: ['stylelint-order'],
  rules: {
    'declaration-empty-line-before': 'never',
    'no-empty-source': null,
    'selector-class-pattern': null,
    'selector-pseudo-class-no-unknown': [
      true,
      {
        ignorePseudoClasses: ['deep', 'global', 'slotted', 'export', 'import', 'v-deep', 'v-global', 'v-slotted'],
      },
    ],
    'order/properties-order': [
      propertyGroups,
      {
        emptyLineBeforeUnspecified: 'never',
        unspecified: 'bottom',
      },
    ],
  },
  overrides: [
    {
      files: ['**/*.vue', '**/*.html'],
      customSyntax: 'postcss-html',
    },
    {
      files: ['**/*.less'],
      customSyntax: 'postcss-less',
    },
  ],
}
