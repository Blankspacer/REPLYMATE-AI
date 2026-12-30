import { GoogleGenAI } from '@google/genai';

// Live API (BidiGenerateContent) and /voices require v1beta (SDK 3.0+ defaults to v1).
export const liveAi = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});
