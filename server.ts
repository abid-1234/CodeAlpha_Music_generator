import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "25mb" }));

// Server-side Gemini AI client initialization
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    service: "AI Music Studio Neural Backend",
    timestamp: new Date().toISOString(),
  });
});

// AI Music Generation Endpoint using Gemini 3.7 Flash
app.post("/api/music/generate", async (req, res) => {
  try {
    const {
      prompt,
      genre = "classical",
      bpm = 120,
      keyScale = "C Major",
      timeSignature = "4/4",
      temperature = 1.0,
      tracksToGenerate = ["melody", "chords", "bass", "drums"],
      bars = 8,
    } = req.body;

    const systemPrompt = `You are a world-class AI music composer, musicologist, and algorithmic MIDI generator.
Your job is to generate rich, musically coherent, and stylistically accurate multi-track musical compositions based on user instructions.
Each composition consists of precise note sequences with exact pitch (MIDI note numbers 24-108, e.g. 60=Middle C), startTime (in beats, starting at 0), duration (in beats, e.g. 0.5=eighth note, 1.0=quarter note, 2.0=half note, 4.0=whole note), and velocity (1-127).
For drums, use standard General MIDI percussion note mapping: 36=Bass Drum/Kick, 38=Acoustic Snare, 42=Closed Hi-Hat, 46=Open Hi-Hat, 39=Hand Clap, 45=Low Tom, 49=Crash Cymbal, 51=Ride.
Ensure the piece adheres strictly to the chosen Key/Scale (${keyScale}), Tempo (${bpm} BPM), Time Signature (${timeSignature}), and requested Genre (${genre}).
Generate around ${bars} bars of music (in 4/4 time, 1 bar = 4.0 beats). Make sure harmony, melody, bassline, and drum groove fit together harmoniously!`;

    const userPrompt = `Generate a ${genre} musical piece with title, mood description, music theory analysis, and multi-track notes for tracks: ${tracksToGenerate.join(", ")}.
User specific request: "${prompt || `A stunning ${genre} track in ${keyScale} at ${bpm} BPM`}".
Generate precise note data for 8 bars (total 32 beats).`;

    const response = await ai.models.generateContent({
      model: "gemini-3.7-flash",
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        temperature: Math.min(Math.max(temperature, 0.2), 1.8),
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: "Creative title for the generated composition" },
            genre: { type: Type.STRING, description: "Musical genre" },
            bpm: { type: Type.NUMBER, description: "Tempo in BPM" },
            keyScale: { type: Type.STRING, description: "Key and scale of the composition" },
            timeSignature: { type: Type.STRING, description: "Time signature" },
            description: { type: Type.STRING, description: "Brief musical description and stylistic commentary" },
            theoryAnalysis: {
              type: Type.OBJECT,
              properties: {
                chordProgression: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Roman numerals & chord names (e.g. ['Dm7', 'G7', 'Cmaj7', 'Am7'])" },
                scaleDegreesUsed: { type: Type.STRING, description: "Notable scale modes or melodic devices" },
                rhythmicMotif: { type: Type.STRING, description: "Explanation of rhythm & groove" },
              },
              required: ["chordProgression", "scaleDegreesUsed", "rhythmicMotif"],
            },
            tracks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING, description: "Track identifier (e.g. 'track-melody', 'track-chords', 'track-bass', 'track-drums')" },
                  name: { type: Type.STRING, description: "Display name (e.g. 'Lead Melody', 'Grand Piano Chords', 'Synth Bass', '808 Groove')" },
                  instrument: {
                    type: Type.STRING,
                    description: "Instrument preset: 'piano', 'epiano', 'synth_lead', 'ambient_pad', 'bass', 'strings', 'drums_808', 'organ'",
                  },
                  volume: { type: Type.NUMBER, description: "Volume 0.0 to 1.0" },
                  pan: { type: Type.NUMBER, description: "Stereo panning -1.0 (left) to +1.0 (right)" },
                  notes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        pitch: { type: Type.INTEGER, description: "MIDI note number (e.g. 60 for C4, 62 for D4)" },
                        startTime: { type: Type.NUMBER, description: "Start time in beats from beginning (e.g. 0.0, 1.0, 2.5)" },
                        duration: { type: Type.NUMBER, description: "Duration in beats (e.g. 0.5, 1.0, 2.0)" },
                        velocity: { type: Type.INTEGER, description: "MIDI velocity 1 to 127" },
                      },
                      required: ["pitch", "startTime", "duration", "velocity"],
                    },
                  },
                },
                required: ["id", "name", "instrument", "notes"],
              },
            },
          },
          required: ["title", "genre", "bpm", "keyScale", "tracks", "description", "theoryAnalysis"],
        },
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("No response received from AI model");
    }

    const data = JSON.parse(text);
    res.json({
      success: true,
      data,
      source: "gemini-3.7-flash",
    });
  } catch (error: any) {
    console.error("AI Music Generation Error:", error);
    res.status(500).json({
      success: false,
      error: error?.message || "Failed to generate AI music composition",
    });
  }
});

// AI Music Theory & Chord Analysis Endpoint
app.post("/api/music/analyze", async (req, res) => {
  try {
    const { tracks, bpm, keyScale, title } = req.body;

    const response = await ai.models.generateContent({
      model: "gemini-3.7-flash",
      contents: `Analyze this musical composition titled "${title || "Untitled"}" in ${keyScale} at ${bpm} BPM.
Here is the track summary:
${JSON.stringify(
  tracks.map((t: any) => ({
    name: t.name,
    instrument: t.instrument,
    noteCount: t.notes?.length || 0,
    samplePitches: t.notes?.slice(0, 8).map((n: any) => n.pitch),
  }))
)}

Provide an insightful music theory critique, harmonic breakdown, arrangement suggestions, and mix recommendations.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            harmonicAnalysis: { type: Type.STRING, description: "Harmonic structure and chord progressions" },
            melodicContour: { type: Type.STRING, description: "Melodic analysis and voice leading assessment" },
            rhythmAndGroove: { type: Type.STRING, description: "Rhythmic feel, syncopation, and cadence" },
            mixMasteringTips: { type: Type.ARRAY, items: { type: Type.STRING }, description: "3-4 actionable audio production & mix tips" },
            suggestedNextVariations: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Creative arrangement suggestions" },
          },
          required: ["harmonicAnalysis", "melodicContour", "rhythmAndGroove", "mixMasteringTips", "suggestedNextVariations"],
        },
      },
    });

    const data = JSON.parse(response.text || "{}");
    res.json({ success: true, analysis: data });
  } catch (error: any) {
    console.error("Analysis Error:", error);
    res.status(500).json({ success: false, error: error?.message || "Analysis failed" });
  }
});

// AI Music Transformation (Auto-Harmonize, Style Transfer, Humanize, Counterpoint)
app.post("/api/music/transform", async (req, res) => {
  try {
    const { transformationType, track, keyScale, bpm, targetStyle } = req.body;

    const prompt = `Transform this musical track (${track.name}, ${track.notes?.length} notes) using transformation: "${transformationType}".
Target Style: ${targetStyle || "Original"} in key ${keyScale} at ${bpm} BPM.
Input notes: ${JSON.stringify(track.notes?.slice(0, 32) || [])}
Return transformed note sequence maintaining musical coherence.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.7-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            transformationName: { type: Type.STRING },
            notes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  pitch: { type: Type.INTEGER },
                  startTime: { type: Type.NUMBER },
                  duration: { type: Type.NUMBER },
                  velocity: { type: Type.INTEGER },
                },
                required: ["pitch", "startTime", "duration", "velocity"],
              },
            },
            notesChanged: { type: Type.INTEGER },
            commentary: { type: Type.STRING },
          },
          required: ["transformationName", "notes", "commentary"],
        },
      },
    });

    const data = JSON.parse(response.text || "{}");
    res.json({ success: true, result: data });
  } catch (error: any) {
    console.error("Transformation Error:", error);
    res.status(500).json({ success: false, error: error?.message || "Transformation failed" });
  }
});

async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AI Music Studio Server running on http://localhost:${PORT}`);
  });
}

startServer();
