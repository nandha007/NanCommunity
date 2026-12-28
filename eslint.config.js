const firebaseRulesPlugin = require('@firebase/eslint-plugin-security-rules');

const recommended = firebaseRulesPlugin.configs['flat/recommended'];
module.exports = [
  {
    ignores: ['dist/**/*', 'node_modules/**/*'],
  },
  ...(Array.isArray(recommended) ? recommended : [recommended]),
];
