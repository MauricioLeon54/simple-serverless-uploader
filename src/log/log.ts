import { styleText } from 'node:util';

export function logInfo(message: string): void {
  console.log(styleText('blue', message));
}

export function logSuccess(message: string): void {
  console.log(styleText('green', `✅  ${message}`));
}

export function logWarning(message: string): void {
  console.log(styleText('yellow', `⚠️  ${message}`));
}

export function logError(message: string): void {
  console.error(styleText('red', `❌  ${message}`));
}

export function logCommand(command: string): void {
  console.log(styleText('cyan', `\n❯ ${command}`));
}
