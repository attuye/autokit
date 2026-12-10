export interface GenerateOpts {
  json?: boolean;
}

export interface AIProvider {
  generate(prompt: string, opts?: GenerateOpts): Promise<string>;
}

class OllamaProvider implements AIProvider {
  constructor(
    private model = process.env.AUTOKIT_MODEL ?? "qwen3:8b",
    private baseUrl = process.env.OLLAMA_URL ?? "http://localhost:11434",
  ) {}

  async generate(prompt: string, opts?: GenerateOpts): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        prompt,
        stream: false,
        think: false,
        options: { temprature: 0 },
        ...(opts?.json ? { format: "json" } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Ollama error: ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { response: string };
    return data.response;
  }
}

export function getProvider(): AIProvider {
  // Later: switch on process.env.AUTOKIT_PROVIDER (openai, anthropic, ...)
  return new OllamaProvider();
}
