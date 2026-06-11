// Prompt 编辑器适配器接口（预留富文本升级）

import { PromptImageMention } from '../types/imageAsset';

export interface PromptEditorAdapter {
  getRawText(): string;
  getMentions(): PromptImageMention[];
  setValue(rawText: string, mentions: PromptImageMention[]): void;
}
