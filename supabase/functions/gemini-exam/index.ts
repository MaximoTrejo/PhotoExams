// ============================================================================
// SUPABASE EDGE FUNCTION: gemini-exam
// Ubicación: supabase/functions/gemini-exam/index.ts
// Descripción: Backend seguro para comunicarse con Google Gemini API sin
//              exponer GEMINI_API_KEY en el cliente Angular/Ionic.
//              100% autocontenido (sin dependencias externas) para pegar
//              directamente en el Editor Web de Supabase o desplegar por CLI.
// ============================================================================

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Elimina cualquier encabezado Data URL (ej. "data:audio/webm;codecs=opus;base64,")
 * y espacios en blanco para dejar únicamente los bytes Base64 puros que exige Gemini.
 */
function stripDataUrlPrefix(raw?: string): string {
  if (!raw) {
    return '';
  }
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  const withoutHeader =
    trimmed.startsWith('data:') && commaIdx !== -1
      ? trimmed.slice(commaIdx + 1)
      : trimmed.replace(/^data:[^,]+,/, '');
  return withoutHeader.replace(/\s+/g, '');
}

interface GenerateQuestionsPayload {
  action: 'generate-questions';
  syllabus: string;
  imageUrl: string;
  imageBase64?: string;
  imageMimeType?: string;
}

interface AudioPartPayload {
  label: string;
  audioBase64: string;
  audioMimeType?: string;
}

interface EvaluateAnswerPayload {
  action: 'evaluate-answer';
  syllabus: string;
  imageUrl: string;
  questions: string[];
  userAnswer?: string;
  imageBase64?: string;
  imageMimeType?: string;
  audioBase64?: string;
  audioMimeType?: string;
  audioParts?: AudioPartPayload[];
}

interface TranscribeAudioPayload {
  action: 'transcribe-audio';
  audioBase64: string;
  audioMimeType?: string;
}

type EdgeRequestPayload =
  | GenerateQuestionsPayload
  | EvaluateAnswerPayload
  | TranscribeAudioPayload;

interface FeedbackErrorItem {
  original: string;
  corrected: string;
  explanation: string;
}

interface FeedbackSuggestionItem {
  advice: string;
  example?: string;
}

interface QuestionReviewItem {
  title: string;
  studentAnswer: string;
  correction: string;
  simplePhrases: string[];
  suggestedVocab: string[];
}

interface TopicEvaluationRow {
  topic: string;
  howApplied: string;
  simpleCorrection: string;
}

interface StructuredFeedbackResponse {
  hasErrors: boolean;
  noErrorsMessage: string;
  errores: FeedbackErrorItem[];
  aciertos: string[];
  sugerencias: FeedbackSuggestionItem[];
  questionReviews?: QuestionReviewItem[];
  topicGrid?: TopicEvaluationRow[];
  transcript?: string;
  rawMarkdown?: string;
}

/**
 * Convierte la URL de la fotografía a una resolución ligera optimizada para IA (512x384, q=65),
 * reduciendo el peso en un 75% (~25 KB) para que la descarga en el servidor y el análisis visual
 * de Gemini sean mucho más rápidos sin afectar la calidad que ve el usuario en su pantalla.
 */
function toLightweightAiImageUrl(url: string): string {
  try {
    const cleanUrl = url.replace(/[?&]random=\d+/g, '');
    if (cleanUrl.includes('images.unsplash.com')) {
      return cleanUrl
        .replace(/w=\d+/g, 'w=512')
        .replace(/h=\d+/g, 'h=384')
        .replace(/q=\d+/g, 'q=65');
    }
    if (cleanUrl.includes('picsum.photos')) {
      return cleanUrl.replace(/\/800\/600/g, '/512/384');
    }
    return cleanUrl;
  } catch {
    return url;
  }
}

/**
 * Descarga la imagen en versión ligera desde imageUrl en caso de que el cliente no envíe imageBase64.
 */
async function resolveImageInlineData(
  imageUrl: string,
  imageBase64?: string,
  imageMimeType?: string,
  timeoutMs = 3500
): Promise<{ data: string; mimeType: string } | null> {
  if (imageBase64 && imageBase64.trim().length > 0) {
    const cleanBase64 = stripDataUrlPrefix(imageBase64);
    return {
      data: cleanBase64,
      mimeType: (imageMimeType || 'image/jpeg').split(';')[0].trim(),
    };
  }

  if (!imageUrl) {
    return null;
  }

  try {
    const fastUrl = toLightweightAiImageUrl(imageUrl);
    const response = await fetch(fastUrl, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return null;
    }
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const arrayBuffer = await response.arrayBuffer();
    const base64Data = uint8ArrayToBase64(new Uint8Array(arrayBuffer));
    return {
      data: base64Data,
      mimeType: contentType.split(';')[0].trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Construye el prompt para generar:
 * A) 5 preguntas de la imagen ("questions") basadas en el banco real de preguntas del estudiante.
 * B) 4 preguntas personales orales ("personalQuestions") inspiradas en las tarjetas reales del examen.
 * C) 3 palabras de vocabulario ("vocabulary") útiles para la escena.
 */
function buildQuestionsPrompt(syllabus: string, imageContext: string): string {
  return `Actúa como un examinador de inglés en un examen oral ("1) Talk about the picture" + "2) Answer these questions").
Observa la fotografía adjunta únicamente para identificar:
- Si aparece un hombre solo ("he" / "the man"), una mujer sola ("she" / "the woman"), una pareja ("he/she" + "his wife" / "her husband") o un grupo de personas ("they").

Tu objetivo es devolver en un único JSON:
A) "questions": Exactamente 7 preguntas GENERALES sobre la fotografía tomadas del BANCO OFICIAL DE PREGUNTAS DE LA IMAGEN (incluyendo SIEMPRE una pregunta con "should" y una con "must / mustn't").
B) "personalQuestions": Exactamente 4 preguntas personales dirigidas al estudiante ("you"), priorizando las del BANCO DE PREGUNTAS PERSONALES REALES y combinando con alguna variante del mismo estilo según los temas del resumen.
C) "vocabulary": Exactamente 3 palabras o expresiones cortas de vocabulario útiles para describir esta foto.

**REGLA ESTRICTA PARA "questions" (1. Talk about the picture):**
- Las preguntas deben ser CORTAS y GENERALES exactamente como en las tarjetas impresas del examen.
- SOLO adapta el pronombre o sujeto según quién aparezca en la foto ("he", "she", "they", "the man", "the woman", "his wife", "her husband", "his/her friend").
- SIEMPRE incluye entre las 7 preguntas de la imagen:
  1) Una pregunta con **SHOULD** (ej. "What should he/she/they do now? What advice would you give him/her/them?").
  2) Una pregunta con **MUST / MUSTN'T** (ej. "What must he/she/they do in this place? What mustn't they do there?").
- PROHIBIDO agregar objetos específicos de la foto o situaciones inventadas dentro de la pregunta.
  - INCORRECTO: "What are they doing with the laptop?" -> CORRECTO: "What are they doing?"
  - INCORRECTO: "What advice would you give them if they have to finish a project today?" -> CORRECTO: "What should they do now? What advice would you give them?"
  - INCORRECTO: "What will happen if they don't stop laughing?" -> CORRECTO: "What will happen next?" o "What will happen later?"

**A. BANCO OFICIAL DE PREGUNTAS GENERALES DE LA IMAGEN (elige 7 que cubran distintos tiempos verbales + should + must, adaptando solo he/she/they/the man/the woman):**
- "Who is she? Where is she?" / "Who is he? Where is he?" / "Who are they? Where are they?"
- "What does he look like?" / "What does she look like?" / "Describe the person in the picture."
- "What are they doing?" / "What is he doing?" / "What is she doing?"
- "How is the man feeling? What has happened?" / "How is she feeling? What has happened to her?" / "How are they feeling?"
- "How long has he been there?" / "How long has she been there?" / "How long have they been there?"
- "How was his life different in the past? What did he use to do when he was younger?" / "How was her life different in the past? What did she use to do when she was younger?"
- "What should he do now? What advice would you give him?" / "What should she do now? What advice would you give her?" / "What should they do now? What advice would you give them?"
- "What must he do in this place? What mustn't he do there?" / "What must she do in this place? What mustn't she do there?" / "What must they do in this place? What mustn't they do there?"
- "What is he going to do after this? What will happen next?" / "What is she going to do after this? What will happen next?" / "What are they going to do after this? What will happen later?"
- "What is his wife going to do?" / "What is her husband going to do?" / "What are their plans for the weekend?"

**B. BANCO DE PREGUNTAS PERSONALES REALES DE EXAMEN (incluye 2 o 3 de esta lista, especialmente las primeras 6, y 1 o 2 generadas del mismo estilo según el resumen):**
1. "Have you ever had the same dream more than once? Describe it."
2. "What kind of people do you get on with? Why?"
3. "Are you studying anything at the moment? How long have you studied that? When did you start?"
4. "Tell us about your past habits."
5. "What should you do when you have a headache, a stomachache or a cough?"
6. "How long have you studied English? Where did you start studying?"
7. "Do you dream regularly? Do you remember your dreams?"
8. "What will you do if someone phones you during the English class?"
9. "When was the last time you went to the doctor's? Why?"
10. "Why are you studying English?"
11. "Are you more of an optimist or a pessimist?"
12. "What rules are there at the place where you work?"
13. "Tell us about something you are excellent at and something you are terrible at doing."
14. "Tell us two tips for someone who is starting a new job next Monday."

**C. INSTRUCCIONES PARA LAS 3 PALABRAS DE VOCABULARIO ("vocabulary"):**
1. Elige 3 palabras o frases útiles en inglés relacionadas directamente con lo que se ve en la foto.
2. Cada objeto debe tener "word" (en inglés), "meaning" (traducción breve en español) y "example" (oración corta en inglés sobre la foto).

**Formato de salida:**
Devuelve exclusivamente un objeto JSON válido con las propiedades "questions" (7 strings), "personalQuestions" (4 strings) y "vocabulary" (3 objetos).

**Resumen de gramática y vocabulario del estudiante:**
${syllabus}

**Fotografía:**
${imageContext}`;
}

/**
 * Construye el prompt exacto de la sección 7.1 para corregir la respuesta del estudiante.
 */
function buildEvaluationPrompt(
  questions: string[],
  userAnswer: string,
  syllabus: string,
  imageContext: string
): string {
  const formattedQuestions = questions
    .map((q, idx) => `${idx + 1}. ${q}`)
    .join('\n');

  return `Actúa como un profesor de inglés práctico y directo que corrige a un estudiante para su examen oral ("1) Talk about the picture" + "2) Answer these questions").

Tu objetivo es darle una **corrección bien puntual** de la descripción de la foto y de **cada pregunta que respondió**, acompañada de **pequeñas frases simples en inglés** que lo ayuden a responder con facilidad y **vocabulario sugerido**.

**Instrucciones clave:**
1. Sé **puntual y concreto**: analiza por separado la descripción de la foto ("1) Talk about the picture") y cada una de las preguntas personales ("Question 1", "Question 2", etc.) que el estudiante haya respondido.
2. En la propiedad **"questionReviews"**, crea un objeto por cada parte/pregunta respondida por el estudiante:
   - **"title"**: el nombre claro de esa parte (ej. "1) Talk about the picture" o "Question 1: Have you ever had the same dream more than once? Describe it.").
   - **"studentAnswer"**: lo que el estudiante dijo o escribió para esa parte en inglés.
   - **"correction"**: corrección puntual y directa en español sobre esa respuesta (si tuvo algún error gramatical muestra cómo decirlo bien en inglés, o si estuvo correcta indícalo y di cómo sonaría más natural).
   - **"simplePhrases"**: **2 o 3 pequeñas frases simples y cortas en inglés** (fáciles de recordar en el examen oral) que le servirían para responder o ampliar esa pregunta/descripción. Ejemplo: *"In the picture I can see two people working"*, *"He looks worried because he has a problem"*, *"Yes, I have had that dream two or three times"*.
   - **"suggestedVocab"**: **2 o 3 palabras o expresiones útiles en inglés con su significado corto en español entre paréntesis** ideales para esa foto o esa pregunta. Ejemplo: *"worried (preocupado)"*, *"in the background (al fondo)"*, *"get on well with (llevarse bien con)"*.
3. En la propiedad **"topicGrid"** (para mostrar una planilla estilo Excel), incluye entre 3 y 6 filas con cada **tema gramatical o de vocabulario evaluado en la tarjeta que hizo el estudiante** (ej. "Present Continuous (Acciones en la foto)", "Present Perfect (What has happened / How long)", "Used to / Past Simple (Hábitos del pasado)", "Should / Would (Dar consejos)", "Going to / Will (Futuro)", "Vocabulario de sentimientos / salud"):
   - **"topic"**: el nombre del tema evaluado en esta tarjeta.
   - **"howApplied"**: cómo lo aplicó el estudiante (cita la frase corta que dijo o indica si lo usó bien / qué estructura usó).
   - **"simpleCorrection"**: la corrección de forma muy sencilla y directa (ej. "✅ ¡Bien aplicado! Estructura correcta." o "✏️ Decir: 'He has been there for two hours' (usar has been)").
4. En **"errores"**, lista únicamente los errores gramaticales reales que cometió (indicando frase original, versión corregida y explicación breve en español). Ignora typos menores.
5. En **"aciertos"**, destaca de forma puntual lo que dijo bien en la descripción o en las preguntas.
6. En **"sugerencias"**, brinda de 2 a 3 consejos prácticos con frases cortas simples ("example") y vocabulario útil.

**Partes / Preguntas evaluadas:**
${formattedQuestions}

**Respuesta del estudiante:**
${userAnswer}

**Resumen de gramática y vocabulario:**
${syllabus}

**Contexto de la fotografía:**
${imageContext}

Devuelve tu evaluación en formato JSON estructurado con las propiedades:
- "topicGrid": lista de filas para la planilla estilo Excel ({ "topic", "howApplied", "simpleCorrection" }).
- "questionReviews": lista de revisiones puntuales por cada parte respondida ({ "title", "studentAnswer", "correction", "simplePhrases", "suggestedVocab" }).
- "hasErrors": booleano que indica si hubo errores gramaticales importantes.
- "noErrorsMessage": mensaje motivador en español cuando no hay errores importantes.
- "errores": lista de objetos con { "original": "frase en inglés", "corrected": "versión corregida en inglés", "explanation": "explicación puntual en español" }.
- "aciertos": lista de textos puntuales en español (con citas en inglés) destacando lo que hizo bien.
- "sugerencias": lista de entre 2 y 3 objetos con { "advice": "sugerencia puntual o vocabulario en español", "example": "frase simple corta en inglés lista para usar" }.`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Obtiene dinámicamente la lista de modelos disponibles en la cuenta si los principales
 * están saturados (HTTP 503) o cambiaron de nombre.
 */
async function fetchAvailableFlashModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) {
      return [];
    }
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    if (!Array.isArray(data.models)) {
      return [];
    }

    return data.models
      .filter(
        (m) =>
          m.name &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          (m.name.includes('gemini') || m.name.includes('flash')) &&
          !m.name.includes('embedding') &&
          !m.name.includes('imagen') &&
          !m.name.includes('image') &&
          !m.name.includes('tts') &&
          !m.name.includes('computer-use') &&
          !m.name.includes('robotics') &&
          !m.name.includes('aqa') &&
          !m.name.includes('veo')
      )
      .map((m) => String(m.name).replace(/^models\//, ''))
      .sort((a, b) => {
        const aFlash = a.includes('flash') ? 0 : 1;
        const bFlash = b.includes('flash') ? 0 : 1;
        return aFlash - bFlash;
      });
  } catch {
    return [];
  }
}

/**
 * Invoca la API de Gemini desactivando el razonamiento oculto (thinkingBudget: 0) en los modelos
 * Flash para reducir la latencia a la mitad, y cambiando de inmediato al modelo ligero si hay
 * alta demanda (HTTP 503) sin esperas innecesarias.
 */
async function callGeminiWithFallback(
  apiKey: string,
  parts: Array<Record<string, unknown>>,
  responseSchema: Record<string, unknown>
): Promise<{ text: string; modelUsed: string }> {
  const preferredModel = Deno.env.get('GEMINI_MODEL')?.trim() || 'gemini-3.8-flash';
  const candidateModels = Array.from(
    new Set([
      preferredModel,
      'gemini-3.8-flash',
      'gemini-3.8-flash-lite',
      'gemini-flash-latest',
      'gemini-flash-lite-latest',
    ])
  );

  let lastErrorText = '';
  let dynamicModelsLoaded = false;

  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const generationConfig: Record<string, unknown> = {
      temperature: 0.3,
      responseMimeType: 'application/json',
      responseSchema,
    };

    // Desactiva el "thinking" interno en los modelos Flash para responder mucho más rápido
    if (model.includes('flash')) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        generationConfig,
      }),
    });

    if (response.ok) {
      const data = await response.json();
      const text: string | undefined =
        data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text && text.trim().length > 0) {
        return { text, modelUsed: model };
      }
      lastErrorText = 'La respuesta de Gemini llegó vacía.';
      continue;
    }

    const errorBody = await response.text();
    lastErrorText = `Modelo ${model} devolvió HTTP ${response.status}: ${errorBody}`;

    // Si Google sugiere un modelo nuevo en el mensaje, lo agregamos a la lista
    const suggestedMatch = errorBody.match(/models\/([a-zA-Z0-9._-]+)/);
    if (suggestedMatch?.[1] && !candidateModels.includes(suggestedMatch[1])) {
      candidateModels.push(suggestedMatch[1]);
    }

    // Si el error es 401/403 (clave inválida) o un error de Base64 mal formado, detenemos de inmediato
    if (
      response.status === 401 ||
      response.status === 403 ||
      errorBody.includes('Base64 decoding failed')
    ) {
      throw new Error(lastErrorText);
    }

    // Si llegamos al final de la lista inicial y aún no cargamos los modelos dinámicos de la cuenta, los consultamos
    if (i === candidateModels.length - 1 && !dynamicModelsLoaded) {
      dynamicModelsLoaded = true;
      const available = await fetchAvailableFlashModels(apiKey);
      for (const dynModel of available) {
        if (!candidateModels.includes(dynModel)) {
          candidateModels.push(dynModel);
        }
      }
    }
  }

  throw new Error(lastErrorText || 'No se pudo obtener respuesta de la API de Gemini.');
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Método no permitido. Utiliza POST.' }),
      {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey || apiKey === 'REEMPLAZAR_POR_UNA_CLAVE_SEGURA') {
      return new Response(
        JSON.stringify({
          error:
            'El secreto GEMINI_API_KEY no está configurado en Supabase Edge Functions.',
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const body = (await req.json()) as EdgeRequestPayload;

    if (!body || !body.action) {
      return new Response(
        JSON.stringify({ error: 'Falta el parámetro "action" en la solicitud.' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Acción para transcribir respuesta oral hablada desde el celular/navegador
    if (body.action === 'transcribe-audio') {
      const cleanAudioBase64 = stripDataUrlPrefix(body.audioBase64);
      if (!cleanAudioBase64) {
        return new Response(
          JSON.stringify({ error: 'No se recibió audio para transcribir.' }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      const audioMimeType = (body.audioMimeType || 'audio/webm').split(';')[0].trim();

      const transcriptionPrompt = `You are transcribing an English student's spoken oral exam practice.
Listen carefully to the audio and transcribe into English text EXACTLY what the student said.

IMPORTANT RULES:
1. Preserve the student's exact words and grammatical structures (even if they made a grammar mistake like "he go" or "she have"), because a teacher will evaluate their grammar next.
2. Add normal punctuation (periods, commas, question marks) so it is readable.
3. If the audio is silent or unintelligible, return an empty string in "transcript".
4. Return ONLY a JSON object with the property "transcript".`;

      const transcriptionSchema = {
        type: 'OBJECT',
        properties: {
          transcript: { type: 'STRING' },
        },
        required: ['transcript'],
      };

      const { text, modelUsed } = await callGeminiWithFallback(
        apiKey,
        [
          { text: transcriptionPrompt },
          {
            inlineData: {
              mimeType: audioMimeType,
              data: cleanAudioBase64,
            },
          },
        ],
        transcriptionSchema
      );

      const parsed = JSON.parse(text) as { transcript?: string };
      return new Response(
        JSON.stringify({
          transcript: (parsed.transcript || '').trim(),
          modelUsed,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const syllabus = (body.syllabus || '').trim();
    if (!syllabus) {
      return new Response(
        JSON.stringify({
          error: 'El resumen de inglés (syllabus) está vacío.',
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const inlineImage = await resolveImageInlineData(
      body.imageUrl,
      body.imageBase64,
      body.imageMimeType,
      body.action === 'evaluate-answer' ? 2000 : 3500
    );

    const imageContext = inlineImage
      ? `Fotografía adjunta como imagen en esta solicitud (URL de referencia: ${body.imageUrl}). Analiza visualmente las personas, objetos, lugar y acciones presentes en la imagen.`
      : `Fotografía de situación cotidiana para práctica oral (URL: ${body.imageUrl}).`;

    if (body.action === 'generate-questions') {
      const prompt = buildQuestionsPrompt(syllabus, imageContext);
      const parts: Array<Record<string, unknown>> = [{ text: prompt }];

      if (inlineImage) {
        parts.push({
          inlineData: {
            mimeType: inlineImage.mimeType,
            data: inlineImage.data,
          },
        });
      }

      const questionsSchema = {
        type: 'OBJECT',
        properties: {
          questions: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          personalQuestions: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          vocabulary: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                word: { type: 'STRING' },
                meaning: { type: 'STRING' },
                example: { type: 'STRING' },
              },
              required: ['word', 'meaning', 'example'],
            },
          },
        },
        required: ['questions', 'personalQuestions', 'vocabulary'],
      };

      const { text, modelUsed } = await callGeminiWithFallback(
        apiKey,
        parts,
        questionsSchema
      );

      const parsed = JSON.parse(text) as {
        questions?: unknown;
        personalQuestions?: unknown;
        vocabulary?: Array<{ word?: string; meaning?: string; example?: string }>;
      };
      const rawQuestions = Array.isArray(parsed.questions)
        ? parsed.questions
            .map((item) => String(item).trim())
            .filter((item) => item.length > 0)
        : [];

      if (rawQuestions.length === 0) {
        throw new Error('Gemini no devolvió preguntas válidas.');
      }

      const normalizedQuestions = rawQuestions.slice(0, 7);
      while (normalizedQuestions.length < 5) {
        normalizedQuestions.push(
          `Question ${normalizedQuestions.length + 1}: What else can you describe about this picture using your notes?`
        );
      }

      const rawPersonalQuestions = Array.isArray(parsed.personalQuestions)
        ? parsed.personalQuestions
            .map((item) => String(item).trim())
            .filter((item) => item.length > 0)
            .slice(0, 4)
        : [];

      const normalizedVocabulary = Array.isArray(parsed.vocabulary)
        ? parsed.vocabulary
            .filter((v) => v && v.word && v.meaning)
            .map((v) => ({
              word: String(v.word).trim(),
              meaning: String(v.meaning).trim(),
              example: String(v.example || '').trim(),
            }))
            .slice(0, 3)
        : [];

      return new Response(
        JSON.stringify({
          questions: normalizedQuestions,
          personalQuestions: rawPersonalQuestions,
          vocabulary: normalizedVocabulary,
          modelUsed,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    if (body.action === 'evaluate-answer') {
      const questions = Array.isArray(body.questions) ? body.questions : [];
      const userAnswer = (body.userAnswer || '').trim();
      const cleanSingleAudio = stripDataUrlPrefix(body.audioBase64);
      const validAudioParts = Array.isArray(body.audioParts)
        ? body.audioParts
            .map((ap) => ({
              label: String(ap.label || 'Respuesta en audio').trim(),
              data: stripDataUrlPrefix(ap.audioBase64),
              mimeType: (ap.audioMimeType || 'audio/mp4').split(';')[0].trim() || 'audio/mp4',
            }))
            .filter((ap) => ap.data.length > 0)
        : [];

      const hasAudio = cleanSingleAudio.length > 0 || validAudioParts.length > 0;

      if (!userAnswer && !hasAudio) {
        return new Response(
          JSON.stringify({ error: 'La respuesta del estudiante está vacía.' }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      const answerContextText = hasAudio
        ? userAnswer
          ? `${userAnswer}\n(Además, el estudiante adjuntó grabaciones de voz para las preguntas. Escucha cada audio adjunto, transcríbelos fielmente en la propiedad "transcript" indicando a qué parte corresponden y evalúa tanto lo hablado como lo escrito).`
          : `(El estudiante respondió de forma oral mediante los archivos de audio adjuntos en esta solicitud. Primero transcribe exactamente lo que dijo en inglés dentro de la propiedad "transcript" sin autocorregir su gramática, y luego evalúa todas sus respuestas siguiendo las instrucciones).`
        : userAnswer;

      const prompt = buildEvaluationPrompt(
        questions,
        answerContextText,
        syllabus,
        imageContext
      );

      const parts: Array<Record<string, unknown>> = [{ text: prompt }];
      if (inlineImage) {
        parts.push({
          inlineData: {
            mimeType: inlineImage.mimeType,
            data: inlineImage.data,
          },
        });
      }

      if (validAudioParts.length > 0) {
        for (const ap of validAudioParts) {
          parts.push({ text: `Audio grabado por el estudiante para [${ap.label}]:` });
          parts.push({
            inlineData: {
              mimeType: ap.mimeType,
              data: ap.data,
            },
          });
        }
      } else if (cleanSingleAudio.length > 0) {
        const rawAudioMime = (body.audioMimeType || 'audio/mp4').split(';')[0].trim();
        parts.push({
          inlineData: {
            mimeType: rawAudioMime || 'audio/mp4',
            data: cleanSingleAudio,
          },
        });
      }

      const schemaProperties: Record<string, unknown> = {
        topicGrid: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              topic: { type: 'STRING' },
              howApplied: { type: 'STRING' },
              simpleCorrection: { type: 'STRING' },
            },
            required: ['topic', 'howApplied', 'simpleCorrection'],
          },
        },
        questionReviews: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              studentAnswer: { type: 'STRING' },
              correction: { type: 'STRING' },
              simplePhrases: {
                type: 'ARRAY',
                items: { type: 'STRING' },
              },
              suggestedVocab: {
                type: 'ARRAY',
                items: { type: 'STRING' },
              },
            },
            required: [
              'title',
              'studentAnswer',
              'correction',
              'simplePhrases',
              'suggestedVocab',
            ],
          },
        },
        hasErrors: { type: 'BOOLEAN' },
        noErrorsMessage: { type: 'STRING' },
        errores: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              original: { type: 'STRING' },
              corrected: { type: 'STRING' },
              explanation: { type: 'STRING' },
            },
            required: ['original', 'corrected', 'explanation'],
          },
        },
        aciertos: {
          type: 'ARRAY',
          items: { type: 'STRING' },
        },
        sugerencias: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              advice: { type: 'STRING' },
              example: { type: 'STRING' },
            },
            required: ['advice'],
          },
        },
      };

      const requiredFields = [
        'topicGrid',
        'questionReviews',
        'hasErrors',
        'noErrorsMessage',
        'errores',
        'aciertos',
        'sugerencias',
      ];

      // Solo pedimos "transcript" cuando el estudiante envió audio, ahorrando tokens y tiempo en respuestas escritas
      if (hasAudio) {
        schemaProperties.transcript = { type: 'STRING' };
        requiredFields.unshift('transcript');
      }

      const evaluationSchema = {
        type: 'OBJECT',
        properties: schemaProperties,
        required: requiredFields,
      };

      const { text, modelUsed } = await callGeminiWithFallback(
        apiKey,
        parts,
        evaluationSchema
      );

      const parsed = JSON.parse(text) as StructuredFeedbackResponse;

      // Construir también una versión Markdown estructurada con las 3 secciones obligatorias
      const erroresSection =
        parsed.errores && parsed.errores.length > 0
          ? parsed.errores
              .map(
                (err) =>
                  `- **Original:** "${err.original}"\n  **Corrección:** "${err.corrected}"\n  **Explicación:** ${err.explanation}`
              )
              .join('\n')
          : parsed.noErrorsMessage ||
            'La respuesta no presenta errores gramaticales relevantes.';

      const aciertosSection =
        parsed.aciertos && parsed.aciertos.length > 0
          ? parsed.aciertos.map((acierto) => `- ${acierto}`).join('\n')
          : '- Lograste comunicar tus ideas principales en inglés en relación con las preguntas.';

      const sugerenciasSection =
        parsed.sugerencias && parsed.sugerencias.length > 0
          ? parsed.sugerencias
              .map((sug) =>
                sug.example
                  ? `- ${sug.advice} Ejemplo: *"${sug.example}"*`
                  : `- ${sug.advice}`
              )
              .join('\n')
          : '- Continúa practicando con oraciones completas aplicando los temas de tu resumen.';

      const rawMarkdown = `### Errores\n\n${erroresSection}\n\n### Aciertos\n\n${aciertosSection}\n\n### Sugerencias\n\n${sugerenciasSection}`;

      const feedbackResponse: StructuredFeedbackResponse = {
        hasErrors: Boolean(parsed.hasErrors && parsed.errores?.length > 0),
        noErrorsMessage:
          parsed.noErrorsMessage ||
          'La respuesta no presenta errores gramaticales relevantes.',
        errores: Array.isArray(parsed.errores) ? parsed.errores : [],
        aciertos: Array.isArray(parsed.aciertos) ? parsed.aciertos : [],
        sugerencias: Array.isArray(parsed.sugerencias) ? parsed.sugerencias : [],
        questionReviews: Array.isArray(parsed.questionReviews)
          ? parsed.questionReviews
          : [],
        topicGrid: Array.isArray(parsed.topicGrid) ? parsed.topicGrid : [],
        transcript: (parsed.transcript || userAnswer || '').trim(),
        rawMarkdown,
      };

      return new Response(
        JSON.stringify({
          feedback: feedbackResponse,
          modelUsed,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Acción no reconocida.' }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Error interno al procesar la solicitud con Gemini.';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
