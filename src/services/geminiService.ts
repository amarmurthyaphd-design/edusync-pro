import { GoogleGenAI, Type } from "@google/genai";

export interface AIAnalysisResult {
  summary: string;
  topPerformers: string[];
  atRiskStudents: string[];
  recommendations: string[];
}

const getApiKey = () => {
  return process.env.GEMINI_API_KEY || (import.meta as any).env?.VITE_GEMINI_API_KEY || "";
};

export async function analyzeClassPerformance(classData: any): Promise<AIAnalysisResult> {
  const ai = new GoogleGenAI({ apiKey: getApiKey() });
  const model = "gemini-1.5-flash-latest";
  
  console.log("Analyzing class performance for:", classData.name);
  
  const prompt = `
    Analyze the following academic class data and provide insights.
    Class Name: ${classData.name}
    Students: ${JSON.stringify(classData.students)}
    Attendance: ${JSON.stringify(classData.attendance)}
    Marks: ${JSON.stringify(classData.marks)}
    
    Provide a JSON response with the following structure:
    {
      "summary": "A brief summary of overall class performance and attendance.",
      "topPerformers": ["List of student names who are doing exceptionally well"],
      "atRiskStudents": ["List of student names who need attention due to low attendance or marks"],
      "recommendations": ["Actionable steps for the teacher to improve class outcomes"]
    }
  `;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            topPerformers: { type: Type.ARRAY, items: { type: Type.STRING } },
            atRiskStudents: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["summary", "topPerformers", "atRiskStudents", "recommendations"],
        },
      },
    });

    console.log("AI Analysis response received");
    return JSON.parse(response.text || "{}");
  } catch (error) {
    console.error("AI Analysis Error:", error);
    throw error;
  }
}

export async function generateStudentFeedback(student: any, performance: any): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: getApiKey() });
  const model = "gemini-1.5-flash-latest";
  
  console.log("Generating feedback for student:", student.name);

  const prompt = `
    Generate a personalized, encouraging feedback message for the following student based on their performance.
    Student Name: ${student.name}
    Performance Summary: ${JSON.stringify(performance)}
    
    The feedback should be professional, constructive, and motivating.
  `;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
    });

    console.log("AI Feedback response received");
    return response.text || "Could not generate feedback.";
  } catch (error) {
    console.error("AI Feedback Error:", error);
    throw error;
  }
}

export async function generateGeneralAnalysis(className: string, studentCount: number): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: getApiKey() });
  const model = "gemini-1.5-flash-latest";
  
  console.log("Generating general analysis for class:", className);

  const prompt = `As an academic AI assistant, provide a comprehensive academic analysis and strategic recommendations for the class "${className}". 
    Consider the following data:
    - Total Students: ${studentCount}
    - Recent Attendance Trends
    - Overall Performance Metrics
    
    Provide:
    1. A high-level academic summary.
    2. Three strategic pedagogical recommendations.
    3. A motivational quote for the students.`;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
    });

    console.log("AI General Analysis response received");
    return response.text || "Analysis complete.";
  } catch (error) {
    console.error("AI General Analysis Error:", error);
    throw error;
  }
}

export async function testAIConnection(): Promise<boolean> {
  const ai = new GoogleGenAI({ apiKey: getApiKey() });
  const model = "gemini-1.5-flash-latest";
  
  try {
    const response = await ai.models.generateContent({
      model,
      contents: "Respond with 'OK' if you can hear me.",
    });
    return response.text?.trim().toUpperCase().includes("OK") || false;
  } catch (error) {
    console.error("AI Connection Test Failed:", error);
    return false;
  }
}
