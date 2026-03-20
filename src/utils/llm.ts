import OpenAI from 'openai';
import { z } from 'zod';

const ModelConfig = z.object({
  model: z.string(),
  temperature: z.number().min(0).max(2).default(0.7),
});

export interface LLMConfig {
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface MessageContent {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string };
}

export class LLMClient {
  private client: OpenAI;
  private defaultModel: string;
  private defaultTemperature: number;

  constructor(apiKey?: string) {
    const key = apiKey || process.env.OPENAI_API_KEY;
    if (!key) {
      throw new Error('OpenAI API key is required. Set OPENAI_API_KEY in environment.');
    }
    this.client = new OpenAI({ apiKey: key });
    this.defaultModel = 'gpt-4o';
    this.defaultTemperature = 0.7;
  }

  async complete(prompt: string, config?: LLMConfig): Promise<string> {
    const model = config?.model || this.defaultModel;
    const temperature = config?.temperature ?? this.defaultTemperature;
    const maxTokens = config?.maxTokens || 4096;

    const response = await this.client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: prompt }],
      temperature,
      max_tokens: maxTokens,
    });

    return response.choices[0]?.message?.content || '';
  }

  async completeWithContext(context: { role: string; content: string | MessageContent[] }[], config?: LLMConfig): Promise<string> {
    const model = config?.model || this.defaultModel;
    const temperature = config?.temperature ?? this.defaultTemperature;
    const maxTokens = config?.maxTokens || 4096;

    const messages = context.map(msg => {
      if (typeof msg.content === 'string') {
        return { role: msg.role, content: msg.content };
      }
      return { role: msg.role, content: msg.content as any };
    });

    const response = await this.client.chat.completions.create({
      model,
      messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
      temperature,
      max_tokens: maxTokens,
    });

    return response.choices[0]?.message?.content || '';
  }

  async completeWithImage(imageBase64: string, prompt: string, config?: LLMConfig): Promise<string> {
    const model = config?.model || this.defaultModel;
    const temperature = config?.temperature ?? this.defaultTemperature;
    const maxTokens = config?.maxTokens || 4096;

    const response = await this.client.chat.completions.create({
      model,
      messages: [{
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: {
              url: `data:image/png;base64,${imageBase64}`,
              detail: 'high'
            }
          },
          {
            type: 'text',
            text: prompt || 'Describe esta imagen en detalle.'
          }
        ]
      }],
      temperature,
      max_tokens: maxTokens,
    });

    return response.choices[0]?.message?.content || '';
  }

  async structuredOutput<T extends z.ZodType>(
    prompt: string,
    schema: T,
    config?: LLMConfig
  ): Promise<z.infer<T>> {
    const model = config?.model || this.defaultModel;
    
    const response = await this.client.chat.completions.create({
      model,
      messages: [
        { 
          role: 'system', 
          content: `You must respond with valid JSON matching this schema. No markdown, no explanation, just the JSON object.\n\nSchema: ${JSON.stringify(schema.describe)}` 
        },
        { role: 'user', content: prompt }
      ],
      response_format: { type: 'json_object' },
    });

    const content = response.choices[0]?.message?.content || '{}';
    const parsed = JSON.parse(content);
    return schema.parse(parsed);
  }
}

export const llm = new LLMClient();
