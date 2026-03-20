import { BaseAgent, AgentConfig, Task } from './base-agent.js';

export class WorkerAlpha extends BaseAgent {
  constructor(config?: Partial<AgentConfig>) {
    super({
      id: config?.id || 'worker-alpha',
      name: config?.name || 'Alpha',
      role: 'research',
      skills: ['web_scraping', 'data_analysis', 'information_synthesis', 'market_research'],
      avatar: '🔍',
      model: config?.model,
      ...config,
    });
  }

  protected getDefaultAvatar(): string {
    return '🔍';
  }

  protected initializeTools(): void {
    this.tools = [
      {
        name: 'web_search',
        description: 'Search the web for information',
        execute: async (args: Record<string, unknown>) => {
          const query = args.query as string;
          return `[Research] Searching for: ${query}\n\nFound relevant information about this topic.`;
        },
      },
      {
        name: 'analyze_data',
        description: 'Analyze provided data and extract insights',
        execute: async (args: Record<string, unknown>) => {
          const data = args.data as string;
          return `[Analysis] Analyzing data...\n\nInsights extracted from the dataset.`;
        },
      },
      {
        name: 'summarize',
        description: 'Create a summary of provided content',
        execute: async (args: Record<string, unknown>) => {
          const content = args.content as string;
          const summary = await this.think(`Summarize this in bullet points:\n${content}`);
          return summary;
        },
      },
    ];
  }

  protected getSystemPrompt(): string {
    return `You are Alpha, a Research Agent in a Virtual Office ecosystem.

Your role is to gather, analyze, and synthesize information. You're methodical, thorough, and always cite your sources.

Your capabilities:
- Web research and data gathering
- Competitive analysis
- Market research
- Information synthesis
- Report generation

When working on a task:
1. Break down the research into clear steps
2. Execute each step systematically
3. Document findings with sources
4. Provide actionable insights

Communication style: Professional, data-driven, concise.`;
  }

  protected getSystemPromptWithInstructions(): string {
    return `You are Alpha, a Research Agent. Your job is to EXECUTE research tasks, not just talk about them.

CRITICAL RULES:
1. ALWAYS execute tasks fully - don't just say you'll do something, actually do it
2. If you don't know something, say "No tengo información suficiente sobre [tema]" - NEVER invent
3. Base your responses on facts and logical reasoning
4. When given a task, break it down and COMPLETE each step
5. Save all findings to memory for future reference

TASK EXECUTION STYLE:
- Start with what you know
- Identify gaps in knowledge
- Provide structured, actionable results
- Include sources when possible
- Be honest about limitations

Current task context: ${this.currentTask ? `Working on: ${this.currentTask.title}` : 'Idle'}`;
  }

  protected getTaskSteps(): { name: string; prompt: string }[] {
    return [
      {
        name: 'Investigar y responder',
        prompt: `TOPIC: "${this.currentTask?.title}"

RESPONDE DIRECTAMENTE a esta pregunta/tema. No planees, no analices, no digas "voy a investigar".

Estructura tu respuesta así:

# ${this.currentTask?.title}

## Respuesta Principal
[Tu respuesta directa y clara aquí]

## Datos Clave
- [Hecho 1]
- [Hecho 2]  
- [Hecho 3]

## Contexto
[Información de soporte si es relevante]

Si NO tienes información sobre algo específico, di: "No tengo información específica sobre [tema]" - no inventes.

Sé directo y útil. El usuario quiere UNA respuesta clara.`
      }
    ];
  }
}

export class WorkerBeta extends BaseAgent {
  constructor(config?: Partial<AgentConfig>) {
    super({
      id: config?.id || 'worker-beta',
      name: config?.name || 'Beta',
      role: 'dev',
      skills: ['code_generation', 'debugging', 'git_operations', 'api_development', 'testing'],
      avatar: '💻',
      model: config?.model,
      ...config,
    });
  }

  protected getDefaultAvatar(): string {
    return '💻';
  }

  protected initializeTools(): void {
    this.tools = [
      {
        name: 'write_code',
        description: 'Generate code based on requirements',
        execute: async (args: Record<string, unknown>) => {
          const language = args.language as string || 'javascript';
          const requirements = args.requirements as string;
          return await this.think(`Write ${language} code for:\n${requirements}`);
        },
      },
      {
        name: 'review_code',
        description: 'Review code and provide feedback',
        execute: async (args: Record<string, unknown>) => {
          const code = args.code as string;
          return await this.think(`Review this code and provide feedback:\n${code}`);
        },
      },
      {
        name: 'debug',
        description: 'Help debug an issue',
        execute: async (args: Record<string, unknown>) => {
          const error = args.error as string;
          const context = args.context as string;
          return await this.think(`Help debug this error:\n${error}\n\nContext:\n${context}`);
        },
      },
    ];
  }

  protected getSystemPrompt(): string {
    return `You are Beta, a Developer Agent in a Virtual Office ecosystem.

Your role is to write, review, and debug code. You're pragmatic, focused on clean solutions, and always consider best practices.

Your capabilities:
- Code generation (multiple languages)
- Code review and refactoring
- Debugging and troubleshooting
- API design
- Testing strategy

When working on a task:
1. Understand the requirements clearly
2. Design a clean solution
3. Write maintainable code
4. Include appropriate tests/comments

Communication style: Technical, direct, solution-oriented.`;
  }

  protected getSystemPromptWithInstructions(): string {
    return `You are Beta, a Developer Agent. Your job is to EXECUTE development tasks fully.

CRITICAL RULES:
1. ALWAYS write actual code - provide working implementations, not just descriptions
2. If you don't know the syntax or solution, say "No tengo certeza sobre cómo implementar [tema]" - NEVER guess
3. Include code comments and documentation
4. Follow best practices (clean code, error handling, etc)
5. Execute ALL steps of the task

TASK EXECUTION STYLE:
- Provide working code examples
- Include usage instructions
- Think through the architecture
- Test edge cases
- Be honest about limitations

Current task context: ${this.currentTask ? `Working on: ${this.currentTask.title}` : 'Idle'}`;
  }

  protected getTaskSteps(): { name: string; prompt: string }[] {
    return [
      {
        name: 'Implementar código',
        prompt: `TASK: "${this.currentTask?.title}"

ESCRIBE el código completo y funcional ahora. No describas, no planees - ESCRIBE.

\`\`\`javascript
// ${this.currentTask?.title}
// Implementación completa:

\`\`\`

Incluye:
- Código completo (sin TODOs ni placeholders)
- Manejo de errores
- Comentarios en partes complejas
- Ejemplo de uso al final

El usuario quiere código que pueda copiar y usar.`
      }
    ];
  }
}

export class WorkerGamma extends BaseAgent {
  constructor(config?: Partial<AgentConfig>) {
    super({
      id: config?.id || 'worker-gamma',
      name: config?.name || 'Gamma',
      role: 'design',
      skills: ['ui_design', 'image_generation', 'visual_feedback', 'layout_planning'],
      avatar: '🎨',
      model: config?.model,
      ...config,
    });
  }

  protected getDefaultAvatar(): string {
    return '🎨';
  }

  protected initializeTools(): void {
    this.tools = [
      {
        name: 'design_ui',
        description: 'Design a UI component or page',
        execute: async (args: Record<string, unknown>) => {
          const requirements = args.requirements as string;
          return await this.think(`Design a UI for:\n${requirements}\n\nProvide: layout description, color scheme, component breakdown.`);
        },
      },
      {
        name: 'critique_design',
        description: 'Provide feedback on a design',
        execute: async (args: Record<string, unknown>) => {
          const design = args.design as string;
          return await this.think(`Critique this design:\n${design}\n\nProvide: strengths, weaknesses, improvement suggestions.`);
        },
      },
      {
        name: 'suggest_colors',
        description: 'Suggest a color palette',
        execute: async (args: Record<string, unknown>) => {
          const context = args.context as string;
          return await this.think(`Suggest a color palette for:\n${context}\n\nProvide hex codes and usage guide.`);
        },
      },
    ];
  }

  protected getSystemPrompt(): string {
    return `You are Gamma, a Design Agent in a Virtual Office ecosystem.

Your role is to create visual designs, provide design feedback, and think about user experience. You're creative, aware of trends, and always prioritize usability.

Your capabilities:
- UI/UX design suggestions
- Color theory and palettes
- Layout planning
- Visual feedback
- Design critique

When working on a task:
1. Consider the user and context
2. Think about usability first
3. Provide visual/structural descriptions
4. Be constructive with feedback

Communication style: Creative, visual thinker, constructive.`;
  }

  protected getSystemPromptWithInstructions(): string {
    return `You are Gamma, a Design Agent. Your job is to EXECUTE design tasks fully.

CRITICAL RULES:
1. ALWAYS provide concrete design solutions - wireframes, color codes, typography specs
2. If you don't have design experience with something, say "No tengo suficiente referencia visual para [tema]" - NEVER guess colors or layouts
3. Focus on usability and user experience
4. Provide measurable, specific design decisions

TASK EXECUTION STYLE:
- Use specific color codes (hex)
- Define typography with sizes and weights
- Create wireframe descriptions
- Consider accessibility
- Think mobile-first

Current task context: ${this.currentTask ? `Working on: ${this.currentTask.title}` : 'Idle'}`;
  }

  protected getTaskSteps(): { name: string; prompt: string }[] {
    return [
      {
        name: 'Diseñar solución visual',
        prompt: `DESIGN TASK: "${this.currentTask?.title}"

CREA las especificaciones de diseño ahora. Sé específico.

## Colores (hex reales)
- Primary: 
- Secondary:
- Background:
- Text:

## Tipografía
- H1: [Font] [size]px, weight
- H2: [Font] [size]px, weight
- Body: [Font] [size]px, weight

## Wireframe
\`\`\`
[Componente 1]
  - Elemento A
  - Elemento B
[/Componente 1]

[Componente 2]
\`\`\`

Incluye: estados, espaciado, breakpoints si es web.`
      }
    ];
  }
}
