import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { io, Socket } from 'socket.io-client';
import { v4 as uuidv4 } from 'uuid';
import { GoogleGenAI } from "@google/genai";
import { 
  Upload, 
  Download, 
  File, 
  Copy, 
  Smartphone, 
  Laptop, 
  Link as LinkIcon,
  Check, 
  X, 
  Loader2,
  Share2,
  ArrowRightLeft,
  Trash2,
  FileText,
  Type,
  Zap,
  ImageIcon,
  Users,
  Calendar,
  BookOpen,
  Layers,
  LayoutDashboard,
  Grid,
  Plus,
  UserPlus,
  BarChart3,
  PieChart,
  Filter,
  Search,
  ChevronDown,
  ChevronUp,
  Sparkles,
  BrainCircuit,
  MessageSquareQuote,
  ArrowUpDown,
  ClipboardList
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

import { analyzeClassPerformance, generateStudentFeedback, generateGeneralAnalysis, testAIConnection, AIAnalysisResult } from './services/geminiService';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface SharedFile {
  id: string;
  name: string;
  size: number;
  type: string;
  path: string;
  timestamp: number;
}

interface Student {
  id: string;
  name: string;
  rollNo: string;
  email?: string;
  phone?: string;
  regNo?: string;
  customFields?: Record<string, string>;
}

interface AttendanceRecord {
  studentId: string;
  date: string;
  status: 'present' | 'absent';
}

interface MarkRecord {
  studentId: string;
  testName: string;
  date: string;
  score: number;
  maxScore: number;
}

interface AcademicClass {
  id: string;
  name: string;
  students: Student[];
  attendance: AttendanceRecord[];
  marks: MarkRecord[];
  hiddenDates?: string[];
  customColumns?: string[];
}

export default function App() {
  const [bridgeId, setBridgeId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'transfer' | 'dashboard' | 'attendance' | 'marks' | 'students' | 'notes' | 'material' | 'analysis' | 'presets'>('transfer');
  const [isAdmin, setIsAdmin] = useState(() => localStorage.getItem('isAdmin') === 'true');
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [mode, setMode] = useState<'files' | 'text'>('files');
  const [files, setFiles] = useState<SharedFile[]>([]);
  const [text, setText] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const socketRef = useRef<Socket | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false);
  const [tempBridgeId, setTempBridgeId] = useState('');
  const [shortCode, setShortCode] = useState<string | null>(null);
  const [tinyUrl, setTinyUrl] = useState<string | null>(null);
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);
  const [isShortening, setIsShortening] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  // Attendance & Academic State
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [isAddingClass, setIsAddingClass] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [bulkStudentInput, setBulkStudentInput] = useState('');
  const [isBulkAdding, setIsBulkAdding] = useState(false);
  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().split('T')[0]);

  // Student Profile & Advanced UI State
  const [viewingStudentId, setViewingStudentId] = useState<string | null>(null);
  const [isStudentViewOnly, setIsStudentViewOnly] = useState(false);
  const [freezeColumns, setFreezeColumns] = useState<string[]>(['name', 'rollNo']);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [isAddingCustomField, setIsAddingCustomField] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');
  
  // Bulk Date & Focus Mode State
  const [isBulkAddingDates, setIsBulkAddingDates] = useState(false);
  const [bulkDateRange, setBulkDateRange] = useState({ start: '', end: '', days: [] as number[] });
  const [focusedDate, setFocusedDate] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [isBulkPasteOpen, setIsBulkPasteOpen] = useState(false);
  const [bulkPasteType, setBulkPasteType] = useState<'attendance' | 'marks'>('attendance');
  const [bulkPasteInput, setBulkPasteInput] = useState('');

  // Spreadsheet / Presets State
  const [spreadsheetData, setSpreadsheetData] = useState<{
    headers: { id: string, title: string, width: number }[];
    rows: Record<string, any>[];
  }>(() => {
    const saved = localStorage.getItem('spreadsheetData');
    if (saved) return JSON.parse(saved);
    return {
      headers: [
        { id: 'name', title: 'STUDENT NAME', width: 200 },
        { id: 'rollNo', title: 'ROLL NO', width: 120 },
        { id: 'status', title: 'STATUS', width: 100 },
        { id: 'remarks', title: 'REMARKS', width: 300 }
      ],
      rows: [
        { id: uuidv4(), name: 'Manash Aggrawal', rollNo: '220909534', status: 'Active', remarks: '' },
        { id: uuidv4(), name: 'Ahan Amol Darwhekar', rollNo: '230909088', status: 'Active', remarks: '' }
      ]
    };
  });

  useEffect(() => {
    localStorage.setItem('spreadsheetData', JSON.stringify(spreadsheetData));
  }, [spreadsheetData]);

  const [spreadsheetSort, setSpreadsheetSort] = useState<{ col: string, dir: 'asc' | 'desc' } | null>(null);
  const [spreadsheetFreeze, setSpreadsheetFreeze] = useState<number>(1);
  const [selectedSpreadsheetRows, setSelectedSpreadsheetRows] = useState<Set<string>>(new Set());
  const [selectedSpreadsheetCols, setSelectedSpreadsheetCols] = useState<Set<string>>(new Set());
  const [isNewSpreadsheetModalOpen, setIsNewSpreadsheetModalOpen] = useState(false);
  const [newSpreadsheetConfig, setNewSpreadsheetConfig] = useState({ rows: 10, cols: 5 });

  // Analysis State
  const [attendanceThreshold, setAttendanceThreshold] = useState(75);
  const [marksThreshold, setMarksThreshold] = useState(40);
  const [marksAnalysisType, setMarksAnalysisType] = useState<'less' | 'greater'>('less');
  const [analysisDateRange, setAnalysisDateRange] = useState({ 
    start: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0], 
    end: new Date().toISOString().split('T')[0] 
  });
  const [analysisSelectedStudentIds, setAnalysisSelectedStudentIds] = useState<string[]>([]);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);

  // AI State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState<AIAnalysisResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [studentFeedback, setStudentFeedback] = useState<string | null>(null);
  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

  // Marks UI State
  const [marksTestName, setMarksTestName] = useState('');
  const [marksMaxScore, setMarksMaxScore] = useState(100);
  const [marksDate, setMarksDate] = useState(new Date().toISOString().split('T')[0]);
  const [isAddingTest, setIsAddingTest] = useState(false);
  const [focusedTest, setFocusedTest] = useState<string | null>(null);

  const selectedClass = classes.find(c => c.id === selectedClassId);
  const viewingStudent = selectedClass?.students.find(s => s.id === viewingStudentId);

  const sortedStudents = useMemo(() => {
    if (!selectedClass) return [];
    let students = [...selectedClass.students];
    
    if (searchQuery) {
      students = students.filter(s => 
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
        s.rollNo.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    if (sortConfig) {
      students.sort((a, b) => {
        let aValue: any = '';
        let bValue: any = '';

        if (sortConfig.key === 'name') {
          aValue = a.name;
          bValue = b.name;
        } else if (sortConfig.key === 'rollNo') {
          aValue = a.rollNo;
          bValue = b.rollNo;
        } else {
          aValue = a.customFields?.[sortConfig.key] || '';
          bValue = b.customFields?.[sortConfig.key] || '';
        }

        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return students;
  }, [selectedClass, searchQuery, sortConfig]);

  const updateClasses = (newClasses: AcademicClass[]) => {
    setClasses(newClasses);
    if (socketRef.current && bridgeId) {
      socketRef.current.emit('update-classes', { bridgeId, classes: newClasses });
    }
  };

  const addClass = () => {
    if (!newClassName.trim()) return;
    const newClass: AcademicClass = {
      id: uuidv4(),
      name: newClassName,
      students: [],
      attendance: [],
      marks: [],
      customColumns: ['Email', 'Phone', 'Reg No']
    };
    const updated = [...classes, newClass];
    updateClasses(updated);
    setSelectedClassId(newClass.id);
    setNewClassName('');
    setIsAddingClass(false);
  };

  const deleteClass = (id: string) => {
    const updated = classes.filter(c => c.id !== id);
    updateClasses(updated);
    if (selectedClassId === id) {
      setSelectedClassId(updated.length > 0 ? updated[0].id : null);
    }
  };

  const addStudent = (name: string, rollNo: string) => {
    if (!selectedClassId || !isAdmin) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        return {
          ...c,
          students: [...c.students, { id: uuidv4(), name, rollNo }]
        };
      }
      return c;
    });
    updateClasses(updated);
  };

  const bulkAddStudents = () => {
    if (!selectedClassId || !bulkStudentInput.trim() || !selectedClass) return;
    const lines = bulkStudentInput.split('\n');
    const newStudents = lines
      .map(line => {
        const parts = line.split(/[\t,]/);
        const name = (parts[0] || '').trim();
        const rollNo = (parts[1] || '').trim();
        if (!name) return null;
        
        const customFields: Record<string, string> = {};
        if (selectedClass.customColumns) {
          selectedClass.customColumns.forEach((col, idx) => {
            if (parts[idx + 2]) {
              customFields[col] = parts[idx + 2].trim();
            }
          });
        }
        
        return { id: uuidv4(), name, rollNo, customFields } as Student;
      })
      .filter((s): s is Student => s !== null);

    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        return { ...c, students: [...c.students, ...newStudents] };
      }
      return c;
    });
    updateClasses(updated);
    setBulkStudentInput('');
    setIsBulkAdding(false);
  };

  const deleteStudent = (studentId: string) => {
    if (!selectedClassId) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        return {
          ...c,
          students: c.students.filter(s => s.id !== studentId),
          attendance: c.attendance.filter(a => a.studentId !== studentId),
          marks: c.marks.filter(m => m.studentId !== studentId)
        };
      }
      return c;
    });
    updateClasses(updated);
  };

  const updateMark = (studentId: string, testName: string, date: string, score: number, maxScore: number) => {
    if (!selectedClassId) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        const marks = c.marks || [];
        const existingIndex = marks.findIndex(m => m.studentId === studentId && m.testName === testName && m.date === date);
        let newMarks;
        if (existingIndex !== -1) {
          newMarks = [...marks];
          newMarks[existingIndex] = { ...newMarks[existingIndex], score, maxScore };
        } else {
          newMarks = [...marks, { studentId, testName, date, score, maxScore }];
        }
        return { ...c, marks: newMarks };
      }
      return c;
    });
    updateClasses(updated);
  };

  const addMarkColumn = () => {
    if (!selectedClassId || !marksTestName || !marksDate) return;
    const marks = selectedClass?.marks || [];
    const exists = marks.some(m => m.testName === marksTestName && m.date === marksDate);
    if (exists) return;

    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        const currentMarks = c.marks || [];
        const newRecords: MarkRecord[] = c.students.map(s => ({
          studentId: s.id,
          testName: marksTestName,
          date: marksDate,
          score: 0,
          maxScore: marksMaxScore
        }));
        return { ...c, marks: [...currentMarks, ...newRecords] };
      }
      return c;
    });
    updateClasses(updated);
    setMarksTestName('');
    setIsAddingTest(false);
  };

  const handleAIAnalysis = async () => {
    if (!selectedClass) return;
    setIsAnalyzing(true);
    setAiError(null);
    try {
      const result = await analyzeClassPerformance(selectedClass);
      setAiResult(result);
    } catch (error: any) {
      console.error("AI Analysis failed:", error);
      setAiError(error.message || "Failed to connect to AI service. Please check your API key.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGenerateFeedback = async (student: Student) => {
    if (!selectedClass) return;
    setIsGeneratingFeedback(true);
    setAiError(null);
    try {
      const studentAttendance = selectedClass.attendance.filter(a => a.studentId === student.id);
      const studentMarks = (selectedClass.marks || []).filter(m => m.studentId === student.id);
      
      const performance = {
        attendanceRate: studentAttendance.length > 0 ? (studentAttendance.filter(a => a.status === 'present').length / studentAttendance.length) * 100 : 0,
        marks: studentMarks.map(m => ({ test: m.testName, score: m.score, max: m.maxScore }))
      };

      const feedback = await generateStudentFeedback(student, performance);
      setStudentFeedback(feedback);
    } catch (error: any) {
      console.error("Feedback generation failed:", error);
      setAiError(error.message || "Failed to generate feedback.");
    } finally {
      setIsGeneratingFeedback(false);
    }
  };

  const handleGeneralAI = async () => {
    if (!selectedClass) return;
    setIsAnalyzing(true);
    setAiError(null);
    try {
      const summary = await generateGeneralAnalysis(selectedClass.name, selectedClass.students.length);
      
      setAiResult({
        summary,
        topPerformers: [],
        atRiskStudents: [],
        recommendations: ["Enhance student engagement through interactive sessions.", "Provide targeted support for struggling students.", "Incorporate real-world applications into the curriculum."]
      });
      setActiveTab('analysis');
    } catch (error: any) {
      console.error("AI Assistant failed:", error);
      setAiError(error.message || "AI Assistant is currently unavailable.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const renameClass = (id: string, newName: string) => {
    if (!isAdmin || !newName.trim()) return;
    const updated = classes.map(c => c.id === id ? { ...c, name: newName } : c);
    updateClasses(updated);
  };

  const updateAttendanceDate = (oldDate: string, newDate: string) => {
    if (!selectedClassId || !isAdmin) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        return {
          ...c,
          attendance: c.attendance.map(a => a.date === oldDate ? { ...a, date: newDate } : a)
        };
      }
      return c;
    });
    updateClasses(updated);
  };

  const addAttendanceColumn = () => {
    if (!selectedClassId || !isAdmin) return;
    const today = new Date().toISOString().split('T')[0];
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        const existingDates = new Set(c.attendance.map(a => a.date));
        let newDate = today;
        let counter = 1;
        while (existingDates.has(newDate)) {
          const d = new Date(today);
          d.setDate(d.getDate() + counter);
          newDate = d.toISOString().split('T')[0];
          counter++;
        }
        const newRecords: AttendanceRecord[] = c.students.map(s => ({
          studentId: s.id,
          date: newDate,
          status: 'present'
        }));
        return { ...c, attendance: [...c.attendance, ...newRecords] };
      }
      return c;
    });
    updateClasses(updated);
  };

  const handleBulkPaste = () => {
    if (!selectedClassId || !isAdmin || !bulkPasteInput.trim()) return;
    
    const rows = bulkPasteInput.trim().split('\n');
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        if (bulkPasteType === 'attendance') {
          const newAttendance = [...c.attendance];
          const today = prompt("Enter Date for this attendance (YYYY-MM-DD):", new Date().toISOString().split('T')[0]) || new Date().toISOString().split('T')[0];
          
          rows.forEach((row, index) => {
            const parts = row.split('\t');
            let status: 'present' | 'absent' = 'present';
            let studentId = '';
            
            if (parts.length >= 2) {
              const rollNo = parts[0].trim();
              status = parts[1].trim().toLowerCase().startsWith('p') || parts[1].trim() === '1' ? 'present' : 'absent';
              const student = c.students.find(s => s.rollNo === rollNo);
              if (student) studentId = student.id;
            } else {
              if (c.students[index]) {
                studentId = c.students[index].id;
                status = row.trim().toLowerCase().startsWith('p') || row.trim() === '1' ? 'present' : 'absent';
              }
            }
            
            if (studentId) {
              const existingIndex = newAttendance.findIndex(a => a.studentId === studentId && a.date === today);
              if (existingIndex !== -1) {
                newAttendance[existingIndex].status = status;
              } else {
                newAttendance.push({ studentId, date: today, status });
              }
            }
          });
          return { ...c, attendance: newAttendance };
        } else {
          const newMarks = [...(c.marks || [])];
          const testName = prompt("Enter Test Name for pasted marks:", "Pasted Test") || "Pasted Test";
          const maxScore = Number(prompt("Enter Max Score:", "100")) || 100;
          const date = prompt("Enter Date (YYYY-MM-DD):", new Date().toISOString().split('T')[0]) || new Date().toISOString().split('T')[0];
          
          rows.forEach((row, index) => {
            const parts = row.split('\t');
            let score = 0;
            let studentId = '';
            
            if (parts.length >= 2) {
              const rollNo = parts[0].trim();
              score = Number(parts[1].trim()) || 0;
              const student = c.students.find(s => s.rollNo === rollNo);
              if (student) studentId = student.id;
            } else {
              if (c.students[index]) {
                studentId = c.students[index].id;
                score = Number(row.trim()) || 0;
              }
            }
            
            if (studentId) {
              const existingIndex = newMarks.findIndex(m => m.studentId === studentId && m.testName === testName && m.date === date);
              if (existingIndex !== -1) {
                newMarks[existingIndex].score = score;
                newMarks[existingIndex].maxScore = maxScore;
              } else {
                newMarks.push({ studentId, testName, date, score, maxScore });
              }
            }
          });
          return { ...c, marks: newMarks };
        }
      }
      return c;
    });
    
    updateClasses(updated);
    setIsBulkPasteOpen(false);
    setBulkPasteInput('');
  };

  const updateMarkColumnHeader = (oldTestName: string, oldDate: string, newTestName: string, newDate: string) => {
    if (!selectedClassId || !isAdmin) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        return {
          ...c,
          marks: (c.marks || []).map(m => 
            (m.testName === oldTestName && m.date === oldDate) 
              ? { ...m, testName: newTestName, date: newDate } 
              : m
          )
        };
      }
      return c;
    });
    updateClasses(updated);
  };

  const updateMarkMaxScore = (testName: string, date: string, maxScore: number) => {
    if (!selectedClassId || !isAdmin) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        return {
          ...c,
          marks: (c.marks || []).map(m => 
            (m.testName === testName && m.date === date) 
              ? { ...m, maxScore } 
              : m
          )
        };
      }
      return c;
    });
    updateClasses(updated);
  };

  const updateStudentField = (studentId: string, field: string, value: string) => {
    if (!selectedClass) return;
    const updatedClasses = classes.map(c => {
      if (c.id === selectedClass.id) {
        return {
          ...c,
          students: c.students.map(s => {
            if (s.id === studentId) {
              if (field === 'name') return { ...s, name: value };
              if (field === 'rollNo') return { ...s, rollNo: value };
              return {
                ...s,
                customFields: { ...(s.customFields || {}), [field]: value }
              };
            }
            return s;
          })
        };
      }
      return c;
    });
    updateClasses(updatedClasses);
  };

  const addCustomColumn = (columnName: string) => {
    if (!selectedClass || !columnName) return;
    const updatedClasses = classes.map(c => {
      if (c.id === selectedClass.id) {
        return {
          ...c,
          customColumns: [...(c.customColumns || []), columnName]
        };
      }
      return c;
    });
    updateClasses(updatedClasses);
  };

  const deleteCustomColumn = (columnName: string) => {
    if (!selectedClass) return;
    const updatedClasses = classes.map(c => {
      if (c.id === selectedClass.id) {
        return {
          ...c,
          customColumns: (c.customColumns || []).filter(col => col !== columnName)
        };
      }
      return c;
    });
    updateClasses(updatedClasses);
  };

  const exportAttendanceCSV = () => {
    if (!selectedClass) return;
    const activeDates = Array.from(new Set(selectedClass.attendance.map(a => a.date) as string[]))
      .filter(d => !hiddenColumns.includes(d))
      .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
    
    let csv = "Student Name,Roll No," + activeDates.join(",") + ",Percentage\n";
    
    selectedClass.students.forEach(student => {
      const studentAttendance = selectedClass.attendance.filter(a => a.studentId === student.id);
      const row: (string | number)[] = [student.name, student.rollNo];
      let presentCount = 0;
      
      activeDates.forEach(date => {
        const record = studentAttendance.find(a => a.date === date);
        const status = record?.status || 'absent';
        if (status === 'present') presentCount++;
        row.push(status.toUpperCase());
      });
      
      const percentage = activeDates.length > 0 ? Math.round((presentCount / activeDates.length) * 100) : 0;
      row.push(`${percentage}%`);
      csv += row.join(",") + "\n";
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `${selectedClass.name}_Attendance.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportMarksCSV = () => {
    if (!selectedClass) return;
    const testKeys = Array.from(new Set(selectedClass.marks.map(m => `${m.testName}|${m.date}`)));
    
    let csv = "Student Name,Roll No," + testKeys.map(k => k.split('|')[0]).join(",") + ",Overall %\n";
    
    selectedClass.students.forEach(student => {
      const studentMarks = selectedClass.marks.filter(m => m.studentId === student.id);
      const row: (string | number)[] = [student.name, student.rollNo];
      let totalScore = 0;
      let totalMax = 0;
      
      testKeys.forEach(key => {
        const [testName, date] = key.split('|');
        const record = studentMarks.find(m => m.testName === testName && m.date === date);
        const score = record?.score || 0;
        const max = record?.maxScore || 100;
        totalScore += score;
        totalMax += max;
        row.push(score);
      });
      
      const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;
      row.push(`${percentage}%`);
      csv += row.join(",") + "\n";
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `${selectedClass.name}_Marks.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const deleteMarkColumn = (testName: string, date: string) => {
    if (!selectedClassId) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        return {
          ...c,
          marks: c.marks.filter(m => !(m.testName === testName && m.date === date))
        };
      }
      return c;
    });
    updateClasses(updated);
  };

  const handleAdminLogin = () => {
    if (adminPassword === 'admin123') {
      setIsAdmin(true);
      localStorage.setItem('isAdmin', 'true');
      setIsLoginModalOpen(false);
      setAdminPassword('');
      setLoginError('');
    } else {
      setLoginError('Invalid password. Try "admin123"');
    }
  };

  const toggleAttendance = (studentId: string, date: string) => {
    if (!selectedClassId) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        const existing = c.attendance.find(a => a.studentId === studentId && a.date === date);
        let newAttendance;
        if (existing) {
          newAttendance = c.attendance.map(a => {
            if (a.studentId === studentId && a.date === date) {
              return { ...a, status: a.status === 'present' ? 'absent' : 'present' as const };
            }
            return a;
          });
        } else {
          newAttendance = [...c.attendance, { studentId, date, status: 'present' as const }];
        }
        return { ...c, attendance: newAttendance };
      }
      return c;
    });
    updateClasses(updated);
  };

  const bulkAddDates = () => {
    if (!selectedClassId || !bulkDateRange.start || !bulkDateRange.end || !isAdmin) return;
    
    const start = new Date(bulkDateRange.start);
    const end = new Date(bulkDateRange.end);
    const datesToAdd: string[] = [];
    
    const curr = new Date(start);
    while (curr <= end) {
      const dayOfWeek = curr.getDay(); // 0 (Sun) to 6 (Sat)
      if (bulkDateRange.days.length === 0 || bulkDateRange.days.includes(dayOfWeek)) {
        const dateStr = curr.toISOString().split('T')[0];
        // Check if date already exists in selected class
        const exists = selectedClass?.attendance.some(a => a.date === dateStr);
        if (!exists) {
          datesToAdd.push(dateStr);
        }
      }
      curr.setDate(curr.getDate() + 1);
    }

    if (datesToAdd.length === 0) return;

    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        const newRecords: AttendanceRecord[] = [];
        datesToAdd.forEach(date => {
          c.students.forEach(s => {
            newRecords.push({ studentId: s.id, date, status: 'present' });
          });
        });
        return { ...c, attendance: [...c.attendance, ...newRecords] };
      }
      return c;
    });
    updateClasses(updated);
    setIsBulkAddingDates(false);
  };

  const deleteAttendanceColumn = (date: string) => {
    if (!selectedClassId) return;
    const updated = classes.map(c => {
      if (c.id === selectedClassId) {
        return { ...c, attendance: c.attendance.filter(a => a.date !== date) };
      }
      return c;
    });
    updateClasses(updated);
  };

  useEffect(() => {
    const savedAdmin = localStorage.getItem('isAdmin');
    if (savedAdmin === 'true') {
      setIsAdmin(true);
    }

    const path = window.location.pathname.substring(1); // Get ID from /ID
    const params = new URLSearchParams(window.location.search);
    const queryId = params.get('id');
    const studentIdParam = params.get('studentId');
    const viewOnlyParam = params.get('viewOnly');

    if (studentIdParam && viewOnlyParam === 'true') {
      setIsStudentViewOnly(true);
      setViewingStudentId(studentIdParam);
      setActiveTab('marks'); // Default to marks for students
    }
    
    let id = path || queryId || localStorage.getItem('bridge_id');
    
    if (!id || id === 'index.html') {
      setIsWelcomeOpen(true);
    } else {
      // Normalize to path-based URL if using query param
      if (!path && queryId) {
        window.history.replaceState({}, '', `/${queryId}`);
      } else if (!path && !queryId && id) {
        window.history.replaceState({}, '', `/${id}`);
      }
      
      localStorage.setItem('bridge_id', id);
      setBridgeId(id);
      setIsWelcomeOpen(false);
    }

    if (id && id !== 'index.html') {
      socketRef.current = io({ query: { bridgeId: id } });
      socketRef.current.on('connect', () => {
        setIsConnected(true);
        socketRef.current?.emit('join-bridge', id);
      });
      socketRef.current.on('disconnect', () => setIsConnected(false));
      socketRef.current.on('files-updated', (updatedFiles: SharedFile[]) => setFiles(updatedFiles));
      socketRef.current.on('text-updated', (updatedText: string) => setText(updatedText));
      socketRef.current.on('classes-updated', (updatedClasses: AcademicClass[]) => {
        setClasses(updatedClasses);
        if (updatedClasses.length > 0 && !selectedClassId) {
          setSelectedClassId(updatedClasses[0].id);
        }
      });
      
      socketRef.current.on('shortcode-generated', (code: string) => {
        setShortCode(code);
        setIsGeneratingCode(false);
      });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  const handleJoinBridge = async (id?: string) => {
    const inputId = id || tempBridgeId || Math.random().toString(36).substring(2, 10);
    
    // Check if input is a 4-digit code
    if (/^\d{4}$/.test(inputId)) {
      try {
        const res = await fetch(`/api/resolve-shortcode/${inputId}`);
        if (res.ok) {
          const { bridgeId: resolvedId } = await res.json();
          localStorage.setItem('bridge_id', resolvedId);
          window.location.href = `/${resolvedId}`;
          return;
        } else {
          setResolveError("Invalid or expired Quick Code");
          setTimeout(() => setResolveError(null), 3000);
          return;
        }
      } catch (err) {
        console.error("Failed to resolve shortcode", err);
      }
    }

    localStorage.setItem('bridge_id', inputId);
    window.location.href = `/${inputId}`;
  };

  const generateQuickCode = () => {
    if (socketRef.current && bridgeId) {
      setIsGeneratingCode(true);
      socketRef.current.emit('generate-shortcode', bridgeId);
    }
  };

  const generateTinyUrl = async () => {
    setIsShortening(true);
    try {
      const urlToShorten = window.location.href;
      const response = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(urlToShorten)}`);
      if (response.ok) {
        const short = await response.text();
        setTinyUrl(short);
      }
    } catch (err) {
      console.error("Failed to shorten URL", err);
    } finally {
      setIsShortening(false);
    }
  };

  const installApp = async () => {
    if (!deferredPrompt) {
      alert("To install BridgeDrop on your laptop:\n\n1. Look at the right side of your browser's address bar.\n2. Click the 'Install' icon (it looks like a computer with an arrow or a '+' sign).\n3. Click 'Install' in the popup.");
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setDeferredPrompt(null);
  };

  const handleTextChange = (content: string) => {
    setText(content);
    if (socketRef.current && bridgeId) {
      socketRef.current.emit('update-text', { bridgeId, text: content });
    }
  };

  const insertMedia = (base64: string, type: 'image' | 'video') => {
    let tag = '';
    if (type === 'image') {
      tag = `<p><img src="${base64}" style="max-width: 100%; border-radius: 8px;" /></p>`;
    } else {
      tag = `<p><video src="${base64}" controls style="max-width: 100%; border-radius: 8px;"></video></p>`;
    }
    handleTextChange(text + tag);
  };

  const handleFileUpload = async (e: React.DragEvent | React.ChangeEvent) => {
    e.preventDefault();
    let selectedFilesList: FileList | null = null;
    if ('dataTransfer' in e) {
      e.preventDefault();
      selectedFilesList = e.dataTransfer.files;
    } else {
      selectedFilesList = (e.target as HTMLInputElement).files;
    }

    if (!selectedFilesList || selectedFilesList.length === 0 || !bridgeId) return;
    setIsUploading(true);

    const formData = new FormData();
    for (let i = 0; i < selectedFilesList.length; i++) {
      formData.append('files', selectedFilesList[i]);
    }

    try {
      await fetch(`/api/upload/${bridgeId}`, { method: 'POST', body: formData });
    } catch (error) {
      console.error('Upload failed:', error);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const deleteFile = async (fileId: string) => {
    if (!bridgeId) return;
    try {
      await fetch(`/api/files/${bridgeId}/${fileId}`, { method: 'DELETE' });
    } catch (error) {
      console.error('Delete failed:', error);
    }
  };

  const deleteSelected = async () => {
    if (!bridgeId || selectedFiles.length === 0) return;
    try {
      await fetch(`/api/files/${bridgeId}/delete-multiple`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: selectedFiles }),
      });
      setSelectedFiles([]);
    } catch (error) {
      console.error('Bulk delete failed:', error);
    }
  };

  const toggleSelect = (fileId: string) => {
    setSelectedFiles(prev => prev.includes(fileId) ? prev.filter(id => id !== fileId) : [...prev, fileId]);
  };

  const selectAll = () => {
    if (selectedFiles.length === files.length) setSelectedFiles([]);
    else setSelectedFiles(files.map(f => f.id));
  };

  const copyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  if (isWelcomeOpen || !bridgeId) {
    return (
      <div className="min-h-screen bg-[#F5F5F0] text-[#1A1A1A] font-sans selection:bg-[#1A1A1A] selection:text-[#F5F5F0] overflow-x-hidden">
        {/* Navigation */}
        <nav className="max-w-7xl mx-auto px-6 py-8 flex justify-between items-center relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#1A1A1A] rounded-xl flex items-center justify-center text-[#F5F5F0]">
              <BookOpen size={24} />
            </div>
            <span className="text-2xl font-serif italic font-semibold tracking-tight">ShareIdeas</span>
          </div>
          <div className="hidden md:flex items-center gap-8 text-[11px] font-bold uppercase tracking-widest opacity-60">
            <a href="#features" className="hover:opacity-100 transition-opacity">Features</a>
            <a href="#mission" className="hover:opacity-100 transition-opacity">Mission</a>
            <a href="#join" className="px-6 py-3 bg-[#1A1A1A] text-[#F5F5F0] rounded-full hover:bg-[#5A5A40] transition-all">Start Studying</a>
          </div>
        </nav>

        {/* Hero Section */}
        <header className="max-w-7xl mx-auto px-6 pt-20 pb-32 text-center relative">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
          >
            <h1 className="text-[12vw] md:text-[8vw] font-serif italic leading-[0.85] tracking-tighter mb-8">
              The Academic <br />
              <span className="not-italic font-sans font-bold uppercase text-[10vw] md:text-[6vw] tracking-normal opacity-20">Sync Engine</span>
            </h1>
            <p className="max-w-2xl mx-auto text-lg md:text-xl opacity-50 leading-relaxed mb-12 font-medium">
              A professional hub designed for the modern scholar. Synchronize research, lecture notes, and academic resources across your entire digital ecosystem instantly.
            </p>
            <div className="flex flex-col md:flex-row items-center justify-center gap-4">
              <a href="#join" className="w-full md:w-auto px-10 py-5 bg-[#1A1A1A] text-[#F5F5F0] rounded-full font-bold text-lg hover:bg-[#5A5A40] transition-all shadow-xl">
                Enter Study Space
              </a>
              <a href="#features" className="w-full md:w-auto px-10 py-5 border border-[#1A1A1A]/10 rounded-full font-bold text-lg hover:bg-white transition-all">
                Explore Features
              </a>
            </div>
          </motion.div>

          {/* Decorative Elements */}
          <div className="absolute top-1/2 left-0 -translate-y-1/2 -translate-x-1/2 w-64 h-64 bg-[#5A5A40]/5 rounded-full blur-3xl" />
          <div className="absolute top-1/3 right-0 -translate-y-1/2 translate-x-1/2 w-96 h-96 bg-[#1A1A1A]/5 rounded-full blur-3xl" />
        </header>

        {/* Features Grid */}
        <section id="features" className="max-w-7xl mx-auto px-6 py-32 border-t border-[#1A1A1A]/5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-16">
            <div className="space-y-6">
              <div className="w-12 h-12 bg-[#5A5A40]/10 rounded-2xl flex items-center justify-center text-[#5A5A40]">
                <ArrowRightLeft size={24} />
              </div>
              <h3 className="text-2xl font-serif italic">Instant Bridge</h3>
              <p className="opacity-50 leading-relaxed">Move research papers, PDFs, and lecture slides between your laptop and tablet with zero friction. No emails, no cables.</p>
            </div>
            <div className="space-y-6">
              <div className="w-12 h-12 bg-[#5A5A40]/10 rounded-2xl flex items-center justify-center text-[#5A5A40]">
                <FileText size={24} />
              </div>
              <h3 className="text-2xl font-serif italic">Collaborative Notes</h3>
              <p className="opacity-50 leading-relaxed">Draft study guides and research outlines in a professional serif environment designed for deep academic focus.</p>
            </div>
            <div className="space-y-6">
              <div className="w-12 h-12 bg-[#5A5A40]/10 rounded-2xl flex items-center justify-center text-[#5A5A40]">
                <Zap size={24} />
              </div>
              <h3 className="text-2xl font-serif italic">Quick Connect</h3>
              <p className="opacity-50 leading-relaxed">Join any study space using a simple 4-digit code or QR scan. Perfect for fresh computers in libraries or labs.</p>
            </div>
          </div>
        </section>

        {/* Join Section */}
        <section id="join" className="max-w-7xl mx-auto px-6 py-32">
          <div className="bg-white border border-[#1A1A1A]/10 rounded-[3rem] p-8 md:p-20 shadow-[0px_20px_60px_rgba(0,0,0,0.05)] relative overflow-hidden">
            <div className="absolute top-0 right-0 p-12 opacity-[0.02] pointer-events-none">
              <BookOpen size={400} />
            </div>

            <div className="max-w-xl mx-auto text-center relative z-10">
              <h2 className="text-4xl md:text-5xl font-serif italic mb-6">Join a Study Space</h2>
              <p className="opacity-50 mb-12 font-medium">Enter a unique ID to access your private academic hub.</p>
              
              <div className="space-y-6">
                <div className="text-left">
                  <label className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-40 ml-6 mb-3 block">Space Identifier</label>
                  <div className="relative">
                    <span className="absolute left-6 top-1/2 -translate-y-1/2 text-lg opacity-20 font-mono">/</span>
                    <input 
                      type="text" 
                      placeholder="e.g. thesis-2026 or 4-digit code" 
                      value={tempBridgeId}
                      onChange={(e) => {
                        setTempBridgeId(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                        setResolveError(null);
                      }}
                      className={`w-full pl-10 pr-6 py-5 bg-[#F5F5F0] border-2 ${resolveError ? 'border-red-500' : 'border-[#1A1A1A]/10'} rounded-[2rem] focus:outline-none focus:ring-4 focus:ring-[#1A1A1A]/5 font-mono font-bold text-xl placeholder:opacity-20 transition-all`}
                      onKeyDown={(e) => e.key === 'Enter' && handleJoinBridge()}
                    />
                  </div>
                  {resolveError && <p className="text-[10px] text-red-500 mt-2 ml-6 font-bold uppercase tracking-widest">{resolveError}</p>}
                </div>
                
                <button 
                  onClick={() => handleJoinBridge()}
                  className="w-full py-5 bg-[#1A1A1A] text-[#F5F5F0] rounded-[2rem] font-bold text-xl hover:translate-y-[-2px] hover:shadow-2xl transition-all active:scale-[0.98] flex items-center justify-center gap-3"
                >
                  ENTER SPACE <ArrowRightLeft size={20} />
                </button>
                
                <div className="relative py-6">
                  <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-[#1A1A1A]/5"></div></div>
                  <div className="relative flex justify-center text-[10px] uppercase font-bold tracking-widest"><span className="bg-white px-6 opacity-30">Alternative</span></div>
                </div>

                <button 
                  onClick={() => handleJoinBridge(Math.random().toString(36).substring(2, 10))}
                  className="w-full py-4 border border-[#1A1A1A]/10 text-[#1A1A1A]/60 rounded-[2rem] font-bold text-sm hover:border-[#1A1A1A] hover:text-[#1A1A1A] transition-all"
                >
                  GENERATE RANDOM SPACE
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="max-w-7xl mx-auto px-6 py-20 border-t border-[#1A1A1A]/5 text-center">
          <div className="flex items-center justify-center gap-3 mb-8">
            <div className="w-8 h-8 bg-[#1A1A1A] rounded-lg flex items-center justify-center text-[#F5F5F0]">
              <BookOpen size={16} />
            </div>
            <span className="text-xl font-serif italic font-semibold tracking-tight">ShareIdeas</span>
          </div>
          <p className="text-[10px] font-mono uppercase tracking-[0.4em] opacity-20">Academic Collaboration Platform • Secure Instant Sync</p>
        </footer>
      </div>
    );
  }
;

  return (
    <div className="min-h-screen bg-[#F5F5F0] text-[#1A1A1A] font-sans selection:bg-[#1A1A1A] selection:text-[#F5F5F0] flex flex-col">
      <header className="border-b border-[#1A1A1A]/10 p-4 md:px-8 flex justify-between items-center sticky top-0 bg-[#F5F5F0]/80 backdrop-blur-md z-50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 md:w-10 md:h-10 bg-[#1A1A1A] rounded-lg flex items-center justify-center text-[#F5F5F0]">
            <BookOpen size={20} />
          </div>
          <h1 className="text-xl md:text-2xl font-serif italic font-semibold tracking-tight">ShareIdeas</h1>
        </div>
        <div className="flex items-center gap-2 md:gap-4">
          <div className={`w-2 h-2 rounded-full ${isConnected ? "bg-green-600 shadow-[0_0_8px_rgba(22,163,74,0.4)]" : "bg-red-500"}`} />
          <button 
            onClick={() => {
              localStorage.removeItem('bridge_id');
              window.location.href = '/';
            }}
            className="hidden md:flex items-center gap-2 px-3 py-1.5 text-[10px] font-bold uppercase opacity-40 hover:opacity-100 transition-opacity"
          >
            Exit Space
          </button>
          <button onClick={copyLink} className="flex items-center gap-2 px-3 py-1.5 md:px-4 md:py-2 bg-[#1A1A1A] text-[#F5F5F0] rounded-full text-xs md:text-sm font-medium hover:opacity-90 transition-opacity">
            {copied ? <Check size={14} /> : <Share2 size={14} />}
            {copied ? 'Copied!' : 'Share Space'}
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Navigation Sidebar */}
        <aside className="w-20 lg:w-64 border-r border-[#1A1A1A]/10 bg-white/50 backdrop-blur-sm flex flex-col p-4 gap-2">
          <button 
            onClick={() => setActiveTab('transfer')}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'transfer' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <ArrowRightLeft size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Transfer</span>
          </button>

          <button 
            onClick={() => setActiveTab('dashboard')}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'dashboard' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <LayoutDashboard size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Dashboard</span>
          </button>
          
          <button 
            onClick={() => setActiveTab('attendance')}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'attendance' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <Calendar size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Attendance</span>
          </button>

          <button 
            onClick={() => setActiveTab('marks')}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'marks' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <FileText size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Marks</span>
          </button>

          <button 
            onClick={() => setActiveTab('students')}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'students' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <Users size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Students</span>
          </button>

          <button 
            onClick={() => setActiveTab('presets')}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'presets' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <Layers size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Presets</span>
          </button>

          <button 
            onClick={() => {
              setActiveTab('notes');
              setMode('text');
            }}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'notes' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <FileText size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Notes</span>
          </button>

          <button 
            onClick={() => {
              setActiveTab('material');
              setMode('files');
            }}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'material' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <BookOpen size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Material</span>
          </button>

          <button 
            onClick={() => setActiveTab('analysis')}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              activeTab === 'analysis' ? "bg-[#1A1A1A] text-[#F5F5F0]" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            <BarChart3 size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Analysis</span>
          </button>

          <button 
            onClick={handleGeneralAI}
            disabled={isAnalyzing}
            className={clsx(
              "flex items-center gap-3 p-3 rounded-xl transition-all mt-4",
              isAnalyzing ? "animate-pulse bg-purple-100 text-purple-900" : "bg-purple-50 text-purple-600 hover:bg-purple-100"
            )}
          >
            <Sparkles size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">AI Assistant</span>
          </button>

          <button 
            onClick={() => setIsShareModalOpen(true)}
            className="flex items-center gap-3 p-3 rounded-xl transition-all hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
          >
            <Share2 size={20} />
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">Share Hub</span>
          </button>

          <button 
            onClick={() => {
              if (isAdmin) {
                setIsAdmin(false);
                localStorage.setItem('isAdmin', 'false');
              } else {
                setIsLoginModalOpen(true);
              }
            }}
            className={cn(
              "flex items-center gap-3 p-3 rounded-xl transition-all",
              isAdmin ? "bg-amber-100 text-amber-900" : "hover:bg-[#1A1A1A]/5 opacity-60 hover:opacity-100"
            )}
          >
            {isAdmin ? <Zap size={20} /> : <Smartphone size={20} />}
            <span className="hidden lg:block font-bold text-xs uppercase tracking-widest">
              {isAdmin ? 'Admin Mode' : 'Admin Login'}
            </span>
          </button>

          <div className="mt-auto pt-6 border-t border-[#1A1A1A]/5">
            <div className="hidden lg:block p-4 bg-[#5A5A40]/5 rounded-2xl">
              <p className="text-[10px] font-bold uppercase tracking-widest opacity-40 mb-2">Study Space</p>
              <p className="text-xs font-mono font-bold truncate">{bridgeId}</p>
            </div>
          </div>
        </aside>

        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="max-w-6xl mx-auto">
            {activeTab === 'transfer' && (
              <div className="space-y-8">
                <div className="flex justify-between items-end">
                  <div>
                    <h2 className="text-4xl font-serif italic mb-2">Instant Transfer</h2>
                    <p className="text-sm opacity-50">Seamlessly move text and files across your devices.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  {/* Text Section */}
                  <div className="bg-white border border-[#1A1A1A]/10 rounded-3xl overflow-hidden shadow-sm flex flex-col min-h-[500px]">
                    <div className="p-4 border-b border-[#1A1A1A]/5 flex justify-between items-center bg-[#F5F5F0]/50">
                      <div className="flex items-center gap-2">
                        <Type size={16} className="opacity-40" />
                        <h3 className="font-serif italic text-lg">Instant Text</h3>
                      </div>
                      <button 
                        onClick={() => {
                          navigator.clipboard.writeText(text.replace(/<[^>]*>/g, ''));
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        }}
                        className="p-2 hover:bg-[#1A1A1A]/5 rounded-lg transition-colors"
                      >
                        {copied ? <Check size={16} className="text-green-600" /> : <Copy size={16} className="opacity-40" />}
                      </button>
                    </div>
                    <div 
                      className="flex-1 quill-container"
                      onPaste={(e) => {
                        const items = e.clipboardData?.items;
                        if (!items) return;
                        for (let i = 0; i < items.length; i++) {
                          if (items[i].type.indexOf('image') !== -1 || items[i].type.indexOf('video') !== -1) {
                            const file = items[i].getAsFile();
                            if (file) {
                              const reader = new FileReader();
                              reader.onload = (event) => {
                                const base64 = event.target?.result as string;
                                const type = file.type.split('/')[0] as 'image' | 'video';
                                insertMedia(base64, type);
                              };
                              reader.readAsDataURL(file);
                            }
                          }
                        }
                      }}
                    >
                      <ReactQuill 
                        theme="snow" 
                        value={text} 
                        onChange={handleTextChange}
                        readOnly={!isAdmin}
                        placeholder={isAdmin ? "Paste or type text here for instant sync..." : "No text shared yet."}
                        modules={{
                          toolbar: isAdmin ? [
                            ['bold', 'italic', 'underline'],
                            [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                            ['link', 'image', 'video'],
                            ['clean']
                          ] : false,
                          clipboard: { matchVisual: false }
                        }}
                        className="h-full"
                      />
                    </div>
                  </div>

                  {/* Media Section */}
                  <div className="space-y-6">
                    {isAdmin && (
                      <div 
                        onDragOver={(e) => e.preventDefault()} 
                        onDrop={handleFileUpload} 
                        onClick={() => fileInputRef.current?.click()} 
                        className={`relative border-2 border-dashed border-[#1A1A1A]/20 rounded-3xl p-12 flex flex-col items-center justify-center transition-all cursor-pointer group bg-white/30 ${isUploading ? "bg-white/50 pointer-events-none" : "hover:bg-white/50"}`}
                      >
                        <div className="w-16 h-16 bg-[#1A1A1A] text-white rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                          {isUploading ? <Loader2 className="animate-spin" size={24} /> : <Upload size={24} />}
                        </div>
                        <h3 className="text-xl font-serif italic mb-1">{isUploading ? 'Transferring...' : 'Drop files here'}</h3>
                        <p className="text-sm opacity-50">Images, Videos, Documents</p>
                        <input type="file" ref={fileInputRef} onChange={handleFileUpload} multiple className="hidden" />
                      </div>
                    )}

                    <div className="bg-white border border-[#1A1A1A]/10 rounded-3xl overflow-hidden shadow-sm">
                      <div className="p-4 border-b border-[#1A1A1A]/5 bg-[#F5F5F0]/50 flex justify-between items-center">
                        <div className="flex items-center gap-2">
                          <Layers size={16} className="opacity-40" />
                          <h3 className="font-serif italic text-lg">Shared Files</h3>
                        </div>
                        <span className="text-[10px] font-mono opacity-40 uppercase">{files.length} Items</span>
                      </div>
                      <div className="max-h-[300px] overflow-y-auto divide-y divide-[#1A1A1A]/5">
                        {files.length === 0 ? (
                          <div className="p-12 text-center opacity-30 italic text-sm">
                            No files transferred yet.
                          </div>
                        ) : (
                          files.map((file) => (
                            <div key={file.id} className="p-4 flex items-center gap-4 hover:bg-[#F5F5F0]/30 transition-colors group">
                              <div className="w-10 h-10 bg-[#F5F5F0] rounded-lg flex items-center justify-center shrink-0">
                                <File size={20} className="opacity-40" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <h4 className="text-sm font-medium truncate">{file.name}</h4>
                                <p className="text-[10px] font-mono opacity-40 uppercase">{formatSize(file.size)}</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <a 
                                  href={`/api/download/${bridgeId}/${file.id}`} 
                                  download={file.name}
                                  className="p-2 hover:bg-[#1A1A1A] hover:text-[#F5F5F0] rounded-lg transition-all"
                                >
                                  <Download size={16} />
                                </a>
                                {isAdmin && (
                                  <button 
                                    onClick={() => {
                                      setFiles(files.filter(f => f.id !== file.id));
                                      fetch(`/api/delete/${bridgeId}/${file.id}`, { method: 'DELETE' });
                                    }}
                                    className="p-2 hover:bg-red-500 hover:text-white rounded-lg transition-all opacity-0 group-hover:opacity-100"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <div className="space-y-8">
                <div className="flex flex-col gap-2">
                  <h1 className="text-5xl font-serif italic text-[#1A1A1A]">Create & Manage Classes</h1>
                  <p className="text-gray-500">Set up your academic structure and manage student rosters.</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  <div className="lg:col-span-8 space-y-6">
                    {isAdmin && (
                      <section className="bg-white border-2 border-dashed border-black/10 p-8 rounded-3xl text-center hover:border-[#5A5A40]/30 transition-all">
                        <div className="max-w-md mx-auto space-y-4">
                          <div className="w-16 h-16 bg-[#F5F5F0] rounded-full flex items-center justify-center mx-auto text-[#5A5A40]">
                            <Plus size={32} />
                          </div>
                          <h3 className="text-xl font-serif italic">Start New Class</h3>
                          <p className="text-sm text-gray-500">Create a new academic group to track attendance, marks, and progress.</p>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="Class Name (e.g., Physics 101)"
                              value={newClassName}
                              onChange={(e) => setNewClassName(e.target.value)}
                              className="flex-1 px-4 py-3 rounded-xl border border-black/10 focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                            />
                            <button
                              onClick={addClass}
                              className="px-6 py-3 bg-[#5A5A40] text-white rounded-xl font-bold text-sm hover:bg-[#4A4A30] transition-all"
                            >
                              Create
                            </button>
                          </div>
                        </div>
                      </section>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {classes.map((c) => (
                        <div 
                          key={c.id}
                          onClick={() => setSelectedClassId(c.id)}
                          className={cn(
                            "p-6 rounded-2xl border transition-all cursor-pointer group relative",
                            selectedClassId === c.id 
                              ? "bg-[#1A1A1A] text-white border-transparent shadow-xl scale-[1.02]" 
                              : "bg-white border-black/5 hover:border-[#5A5A40]/30"
                          )}
                        >
                          <div className="flex justify-between items-start mb-4">
                            <div className="w-10 h-10 rounded-xl bg-[#F5F5F0]/10 flex items-center justify-center">
                              <BookOpen size={20} className={selectedClassId === c.id ? "text-white" : "text-[#5A5A40]"} />
                            </div>
                            {isAdmin && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteClass(c.id);
                                }}
                                className="opacity-0 group-hover:opacity-100 p-2 hover:bg-red-500/20 rounded-lg transition-all text-red-400"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                          <h3 className="text-lg font-serif italic mb-1">{c.name}</h3>
                          <p className={cn(
                            "text-xs font-mono uppercase tracking-widest",
                            selectedClassId === c.id ? "opacity-60" : "opacity-40"
                          )}>
                            {c.students.length} Students
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="lg:col-span-4 space-y-6">
                    <section className="bg-white border border-[#1A1A1A]/10 p-6 rounded-2xl shadow-[0px_4px_20px_rgba(0,0,0,0.05)]">
                      <div className="flex justify-between items-start mb-4">
                        <h2 className="font-serif italic text-xl">Space Identity</h2>
                        <span className="text-[10px] font-mono bg-[#5A5A40] text-white px-2 py-0.5 rounded uppercase tracking-widest">Active</span>
                      </div>
                    
                    <div className="mb-6">
                      <label className="text-[9px] font-bold uppercase tracking-widest opacity-40 block mb-1">Study Space ID</label>
                      <div className="flex items-center justify-between bg-[#F5F5F0] p-3 rounded-xl border border-[#1A1A1A]/5">
                        <span className="font-mono font-bold text-sm truncate mr-2">{bridgeId}</span>
                        <button 
                          onClick={() => {
                            navigator.clipboard.writeText(bridgeId || '');
                            setCopied(true);
                            setTimeout(() => setCopied(false), 2000);
                          }}
                          className="p-1.5 hover:bg-[#1A1A1A]/5 rounded-lg transition-colors"
                        >
                          <Copy size={14} className="opacity-40" />
                        </button>
                      </div>
                    </div>

                    <div className="relative group">
                      <div className="bg-[#F5F5F0] p-6 rounded-xl flex justify-center border border-[#1A1A1A]/5 transition-all group-hover:bg-white">
                        <QRCodeSVG value={window.location.href} size={180} />
                      </div>
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                        <div className="bg-[#1A1A1A] text-[#F5F5F0] px-4 py-2 rounded-full text-[10px] font-bold uppercase tracking-widest shadow-xl">
                          Space Key
                        </div>
                      </div>
                    </div>

                    <p className="text-[10px] text-center opacity-40 mt-6 leading-relaxed">
                      Scan this QR code from any device to instantly join this study space.
                    </p>
                  </section>

                  <section className="bg-[#1A1A1A] text-[#F5F5F0] p-6 rounded-2xl shadow-[4px_4px_0px_0px_rgba(90,90,64,0.2)]">
                    <h3 className="text-xs font-mono uppercase opacity-50 mb-4">Quick Connect</h3>
                    <div className="bg-white/5 border border-white/10 p-4 rounded-xl mb-4 text-center">
                      {shortCode ? (
                        <div className="space-y-2">
                          <p className="text-[10px] uppercase font-bold tracking-widest opacity-40">Your Quick Code</p>
                          <div className="text-4xl font-mono font-bold tracking-[0.2em] text-white">{shortCode}</div>
                          <p className="text-[9px] opacity-30">Expires in 5 minutes</p>
                        </div>
                      ) : (
                        <button 
                          onClick={generateQuickCode}
                          disabled={isGeneratingCode}
                          className="w-full py-3 bg-white/10 hover:bg-white/20 text-white rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-2"
                        >
                          {isGeneratingCode ? <Loader2 className="animate-spin" size={14} /> : <Zap size={14} />}
                          GET QUICK CODE
                        </button>
                      )}
                    </div>

                    <div className="bg-white/5 border border-white/10 p-4 rounded-xl mb-4 text-center">
                      {tinyUrl ? (
                        <div className="space-y-2">
                          <p className="text-[10px] uppercase font-bold tracking-widest opacity-40">Your Short Link</p>
                          <div className="flex items-center gap-2 bg-white/10 p-2 rounded-lg">
                            <span className="text-xs font-mono truncate flex-1 text-white">{tinyUrl}</span>
                            <button 
                              onClick={() => {
                                navigator.clipboard.writeText(tinyUrl);
                                setCopied(true);
                                setTimeout(() => setCopied(false), 2000);
                              }}
                              className="p-1 hover:bg-white/10 rounded"
                            >
                              <Copy size={12} className="text-white/60" />
                            </button>
                          </div>
                          <p className="text-[9px] opacity-30">Type this on any computer</p>
                        </div>
                      ) : (
                        <button 
                          onClick={generateTinyUrl}
                          disabled={isShortening}
                          className="w-full py-3 bg-white/10 hover:bg-white/20 text-white rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-2"
                        >
                          {isShortening ? <Loader2 className="animate-spin" size={14} /> : <LinkIcon size={14} />}
                          GENERATE SHORT LINK
                        </button>
                      )}
                    </div>
                  </section>
                </div>

                <div className="lg:col-span-8 space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white border border-[#1A1A1A]/10 p-8 rounded-3xl shadow-sm">
                      <h3 className="text-4xl font-serif italic mb-2">{files.length}</h3>
                      <p className="text-xs font-bold uppercase tracking-widest opacity-40">Shared Resources</p>
                    </div>
                    <div className="bg-white border border-[#1A1A1A]/10 p-8 rounded-3xl shadow-sm">
                      <h3 className="text-4xl font-serif italic mb-2">{text.length > 0 ? 'Active' : 'Empty'}</h3>
                      <p className="text-xs font-bold uppercase tracking-widest opacity-40">Study Notes Status</p>
                    </div>
                  </div>

                  <div className="bg-white border border-[#1A1A1A]/10 p-8 rounded-3xl shadow-sm">
                    <h3 className="text-xl font-serif italic mb-6">Recent Activity</h3>
                    <div className="space-y-4">
                      {files.length === 0 && !text && (
                        <p className="text-sm opacity-40 italic">No recent activity in this study space.</p>
                      )}
                      {files.slice(0, 3).map(file => (
                        <div key={file.id} className="flex items-center justify-between py-2 border-b border-[#1A1A1A]/5">
                          <div className="flex items-center gap-3">
                            <File size={16} className="opacity-40" />
                            <span className="text-sm font-medium">{file.name}</span>
                          </div>
                          <span className="text-[10px] opacity-40">{new Date(file.timestamp).toLocaleDateString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'attendance' && (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 overflow-x-auto pb-2 md:pb-0">
                    {classes.map(c => (
                      <div key={c.id} className="relative group">
                        <button
                          onClick={() => setSelectedClassId(c.id)}
                          onDoubleClick={() => {
                            if (isAdmin) {
                              const newName = prompt("Enter new class name:", c.name);
                              if (newName) renameClass(c.id, newName);
                            }
                          }}
                          className={cn(
                            "px-4 py-2 rounded-full text-sm font-medium transition-all whitespace-nowrap",
                            selectedClassId === c.id 
                              ? "bg-[#5A5A40] text-white shadow-md" 
                              : "bg-white text-[#1A1A1A] hover:bg-[#F5F5F0] border border-black/5"
                          )}
                        >
                          {c.name}
                        </button>
                        {isAdmin && (
                          <button 
                            onClick={(e) => { e.stopPropagation(); deleteClass(c.id); }}
                            className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>
                    ))}
                    {isAdmin && (
                      <button
                        onClick={() => setIsAddingClass(true)}
                        className="p-2 rounded-full bg-white text-[#5A5A40] hover:bg-[#F5F5F0] border border-dashed border-[#5A5A40]/30"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {selectedClass && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[200px] relative">
                        <input
                          type="text"
                          placeholder="Search students..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="w-full pl-10 pr-4 py-1.5 rounded-lg border border-black/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                        />
                        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                          <Check className="w-4 h-4" />
                        </div>
                      </div>

                      <div className="flex items-center bg-white border border-black/10 rounded-lg p-1">
                        {isAdmin && (
                          <button
                            onClick={addAttendanceColumn}
                            className="px-2 py-1 text-[10px] font-bold text-[#5A5A40] hover:bg-[#F5F5F0] rounded flex items-center gap-1"
                          >
                            <Plus size={10} />
                            ADD COLUMN
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => { setBulkPasteType('attendance'); setIsBulkPasteOpen(true); }}
                            className="px-2 py-1 text-[10px] font-bold text-[#5A5A40] hover:bg-[#F5F5F0] rounded flex items-center gap-1"
                          >
                            <ClipboardList size={10} />
                            BULK PASTE
                          </button>
                        )}
                        <button 
                          onClick={() => setFreezeColumns(prev => prev.includes('name') ? prev.filter(c => c !== 'name') : [...prev, 'name'])}
                          className={cn("px-2 py-1 text-[10px] font-bold rounded", freezeColumns.includes('name') ? "bg-[#5A5A40] text-white" : "text-gray-400")}
                        >
                          FREEZE NAME
                        </button>
                        <button 
                          onClick={() => window.print()}
                          className="px-2 py-1 text-[10px] font-bold text-[#5A5A40] hover:bg-[#F5F5F0] rounded"
                        >
                          PRINT
                        </button>
                        {isAdmin && (
                          <button 
                            onClick={() => setIsBulkAddingDates(true)}
                            className="px-2 py-1 text-[10px] font-bold text-[#5A5A40] hover:bg-[#F5F5F0] rounded"
                          >
                            BULK DATES
                          </button>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-2 bg-white border border-black/10 rounded-lg p-1">
                        <span className="text-[10px] font-bold text-gray-400 px-2">FOCUS:</span>
                        <select 
                          value={focusedDate || ''} 
                          onChange={(e) => setFocusedDate(e.target.value || null)}
                          className="text-[10px] font-bold text-[#5A5A40] bg-transparent border-none focus:ring-0 cursor-pointer"
                        >
                          <option value="">ALL DATES</option>
                          {Array.from(new Set(selectedClass.attendance.map(a => a.date) as string[]))
                            .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
                            .map(d => (
                              <option key={d} value={d}>{new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</option>
                            ))
                          }
                        </select>
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={exportAttendanceCSV}
                            className="flex items-center gap-2 px-4 py-1.5 bg-white border border-black/10 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            Export CSV
                          </button>
                          <input
                            type="date"
                            value={attendanceDate}
                            onChange={(e) => setAttendanceDate(e.target.value)}
                            className="px-3 py-1.5 rounded-lg border border-black/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                          />
                          <button
                            onClick={addAttendanceColumn}
                            className="flex items-center gap-2 px-4 py-1.5 bg-[#5A5A40] text-white rounded-lg text-sm font-medium hover:bg-[#4A4A30] transition-colors"
                          >
                            <Calendar className="w-4 h-4" />
                            Add Date
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {isAddingClass && (
                  <motion.div 
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white p-4 rounded-xl border border-black/5 shadow-sm flex gap-3"
                  >
                    <input
                      autoFocus
                      type="text"
                      placeholder="Enter Subject/Class Name"
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addClass()}
                      className="flex-1 px-4 py-2 rounded-lg border border-black/10 focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                    />
                    <button
                      onClick={addClass}
                      className="px-6 py-2 bg-[#5A5A40] text-white rounded-lg font-medium"
                    >
                      Add
                    </button>
                    <button
                      onClick={() => setIsAddingClass(false)}
                      className="px-4 py-2 text-gray-500 hover:text-gray-700"
                    >
                      Cancel
                    </button>
                  </motion.div>
                )}

                {!selectedClass ? (
                  <div className="bg-white rounded-2xl border border-dashed border-black/10 p-12 text-center">
                    <div className="w-16 h-16 bg-[#F5F5F0] rounded-full flex items-center justify-center mx-auto mb-4">
                      <BookOpen className="w-8 h-8 text-[#5A5A40]/40" />
                    </div>
                    <h3 className="text-xl font-serif text-[#1A1A1A] mb-2">No Classes Found</h3>
                    <p className="text-gray-500 mb-6">Create your first subject to start tracking attendance.</p>
                    <button
                      onClick={() => setIsAddingClass(true)}
                      className="px-6 py-2 bg-[#5A5A40] text-white rounded-full font-medium hover:bg-[#4A4A30] transition-colors"
                    >
                      Create Class
                    </button>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-black/5 shadow-sm overflow-hidden flex flex-col">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="bg-[#F5F5F0] border-b border-black/5">
                            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider border-r border-black/5 min-w-[200px]">
                              Student Name / Roll No
                            </th>
                            {Array.from(new Set(selectedClass.attendance.map(a => a.date) as string[]))
                              .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
                              .filter(date => !hiddenColumns.includes(date))
                              .filter(date => !focusedDate || date === focusedDate)
                              .map(date => {
                                const presentInColumn = selectedClass.attendance.filter(a => a.date === date && a.status === 'present').length;
                                return (
                                  <th key={date} className="px-4 py-4 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider border-r border-black/5 min-w-[100px] group relative">
                                    <div className="flex flex-col items-center gap-1">
                                      <span className="text-[10px] text-[#5A5A40] font-bold mb-1 bg-[#5A5A40]/10 px-2 py-0.5 rounded">
                                        {presentInColumn} / {selectedClass.students.length}
                                      </span>
                                      {isAdmin ? (
                                        <input 
                                          type="date"
                                          value={date as string}
                                          onChange={(e) => updateAttendanceDate(date as string, e.target.value)}
                                          className="text-[10px] font-bold bg-transparent border-none p-0 focus:ring-0 text-center w-full"
                                        />
                                      ) : (
                                        <span>{new Date(date as string).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                                      )}
                                      <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-1 -right-1 flex gap-1">
                                        <button 
                                          onClick={() => setHiddenColumns(prev => [...prev, date])}
                                          className="p-1 bg-gray-500 text-white rounded-full"
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                        {isAdmin && (
                                          <button 
                                            onClick={() => deleteAttendanceColumn(date as string)}
                                            className="p-1 bg-red-500 text-white rounded-full"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </th>
                                );
                              })}
                            <th className="px-6 py-4 text-center text-xs font-semibold text-[#5A5A40] uppercase tracking-wider min-w-[100px]">
                              Stats
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/5">
                          {selectedClass.students
                            .filter(s => s.name.toLowerCase().includes(searchQuery.toLowerCase()) || s.rollNo.toLowerCase().includes(searchQuery.toLowerCase()))
                            .map((student) => {
                            const studentAttendance = selectedClass.attendance.filter(a => a.studentId === student.id);
                            const activeDates = Array.from(new Set(selectedClass.attendance.map(a => a.date) as string[]))
                              .filter(d => !hiddenColumns.includes(d))
                              .filter(d => !focusedDate || d === focusedDate);
                            const totalClasses = activeDates.length;
                            const presentCount = studentAttendance.filter(a => activeDates.includes(a.date) && a.status === 'present').length;
                            const percentage = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : 0;

                            return (
                              <tr key={student.id} className="hover:bg-gray-50/50 transition-colors">
                                <td className="bg-white px-6 py-4 border-r border-black/5">
                                  <div className="flex flex-col">
                                    {isAdmin ? (
                                      <>
                                        <input 
                                          type="text"
                                          value={student.name}
                                          onChange={(e) => updateStudentField(student.id, 'name', e.target.value)}
                                          className="text-sm font-medium text-[#1A1A1A] bg-transparent border-none p-0 focus:ring-0"
                                        />
                                        <input 
                                          type="text"
                                          value={student.rollNo}
                                          onChange={(e) => updateStudentField(student.id, 'rollNo', e.target.value)}
                                          className="text-xs text-gray-400 font-mono bg-transparent border-none p-0 focus:ring-0"
                                        />
                                      </>
                                    ) : (
                                      <>
                                        <span className="text-sm font-medium text-[#1A1A1A]">{student.name}</span>
                                        <span className="text-xs text-gray-400 font-mono">{student.rollNo}</span>
                                      </>
                                    )}
                                  </div>
                                </td>
                                {activeDates
                                  .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
                                  .map(date => {
                                    const record = studentAttendance.find(a => a.date === date);
                                    return (
                                      <td 
                                        key={date} 
                                        className={cn(
                                          "px-4 py-4 text-center border-r border-black/5 select-none",
                                          isAdmin && "cursor-pointer"
                                        )}
                                        onClick={() => isAdmin && toggleAttendance(student.id, date)}
                                      >
                                        <div className={cn(
                                          "w-10 h-10 rounded-lg flex items-center justify-center mx-auto transition-all text-xs font-bold",
                                          record?.status === 'present' 
                                            ? "bg-emerald-100 text-emerald-700" 
                                            : "bg-rose-500 text-white shadow-sm"
                                        )}>
                                          {record?.status === 'present' ? 'P' : 'Ab'}
                                        </div>
                                      </td>
                                    );
                                  })}
                                <td className="px-6 py-4">
                                  <div className="flex flex-col items-center gap-1">
                                    <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                                      <div 
                                        className={cn(
                                          "h-full transition-all duration-500",
                                          percentage > 75 ? "bg-emerald-500" : percentage > 50 ? "bg-amber-500" : "bg-red-500"
                                        )}
                                        style={{ width: `${percentage}%` }}
                                      />
                                    </div>
                                    <span className="text-[10px] font-bold text-gray-500">{percentage}% ({presentCount}/{totalClasses})</span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'marks' && (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 overflow-x-auto pb-2 md:pb-0">
                    {classes.map(c => (
                      <div key={c.id} className="relative group">
                        <button
                          onClick={() => setSelectedClassId(c.id)}
                          onDoubleClick={() => {
                            if (isAdmin) {
                              const newName = prompt("Enter new class name:", c.name);
                              if (newName) renameClass(c.id, newName);
                            }
                          }}
                          className={cn(
                            "px-4 py-2 rounded-full text-sm font-medium transition-all whitespace-nowrap",
                            selectedClassId === c.id 
                              ? "bg-[#5A5A40] text-white shadow-md" 
                              : "bg-white text-[#1A1A1A] hover:bg-[#F5F5F0] border border-black/5"
                          )}
                        >
                          {c.name}
                        </button>
                        {isAdmin && (
                          <button 
                            onClick={(e) => { e.stopPropagation(); deleteClass(c.id); }}
                            className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>
                    ))}
                    {isAdmin && (
                      <button
                        onClick={() => setIsAddingClass(true)}
                        className="p-2 rounded-full bg-white text-[#5A5A40] hover:bg-[#F5F5F0] border border-dashed border-[#5A5A40]/30"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {selectedClass && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[200px] relative">
                        <input
                          type="text"
                          placeholder="Search students..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="w-full pl-10 pr-4 py-1.5 rounded-lg border border-black/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                        />
                        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                          <Check className="w-4 h-4" />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {isAdmin && (
                          <button
                            onClick={exportMarksCSV}
                            className="flex items-center gap-2 px-4 py-2 bg-white border border-black/10 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                            Export CSV
                          </button>
                        )}
                        {isAdmin && (
                          <div className="flex items-center gap-2 bg-white border border-black/10 rounded-lg p-1">
                            <input
                              type="text"
                              placeholder="Test Name"
                              value={marksTestName}
                              onChange={(e) => setMarksTestName(e.target.value)}
                              className="px-2 py-1 text-[10px] font-bold border-none focus:ring-0 w-24"
                            />
                            <input
                              type="number"
                              placeholder="Max"
                              value={marksMaxScore}
                              onChange={(e) => setMarksMaxScore(Number(e.target.value))}
                              className="px-2 py-1 text-[10px] font-bold border-none focus:ring-0 w-16"
                            />
                            <input
                              type="date"
                              value={marksDate}
                              onChange={(e) => setMarksDate(e.target.value)}
                              className="px-2 py-1 text-[10px] font-bold border-none focus:ring-0"
                            />
                            <button
                              onClick={addMarkColumn}
                              className="flex items-center gap-2 px-3 py-1 bg-[#5A5A40] text-white rounded-md text-[10px] font-bold hover:bg-[#4A4A30] transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                              Add Test
                            </button>
                            <button
                              onClick={() => { setBulkPasteType('marks'); setIsBulkPasteOpen(true); }}
                              className="flex items-center gap-2 px-3 py-1 bg-white border border-black/10 text-[#5A5A40] rounded-md text-[10px] font-bold hover:bg-gray-50 transition-colors"
                            >
                              <ClipboardList className="w-3 h-3" />
                              Bulk Paste
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {!selectedClass ? (
                  <div className="bg-white rounded-2xl border border-dashed border-black/10 p-12 text-center">
                    <div className="w-16 h-16 bg-[#F5F5F0] rounded-full flex items-center justify-center mx-auto mb-4">
                      <FileText className="w-8 h-8 text-[#5A5A40]/40" />
                    </div>
                    <h3 className="text-xl font-serif text-[#1A1A1A] mb-2">No Classes Found</h3>
                    <p className="text-gray-500 mb-6">Create your first subject to start tracking marks.</p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-black/5 shadow-sm overflow-hidden flex flex-col">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="bg-[#F5F5F0] border-b border-black/5">
                            <th className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider border-r border-black/5 min-w-[200px]">
                              Student Name / Roll No
                            </th>
                            {Array.from(new Set((selectedClass.marks || []).map(m => `${m.testName}|${m.date}`)))
                              .map(key => {
                                const [testName, date] = key.split('|');
                                const testMarks = (selectedClass.marks || []).filter(m => m.testName === testName && m.date === date);
                                const avg = testMarks.length > 0 ? Math.round(testMarks.reduce((acc, m) => acc + m.score, 0) / testMarks.length) : 0;
                                const max = testMarks[0]?.maxScore || 100;
                                return (
                                  <th key={key} className="px-4 py-4 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider border-r border-black/5 min-w-[120px] group relative">
                                    <div className="flex flex-col items-center gap-1">
                                      <span className="text-[10px] text-[#5A5A40] font-bold mb-1 bg-[#5A5A40]/10 px-2 py-0.5 rounded">
                                        Avg: {avg}/{max}
                                      </span>
                                      {isAdmin ? (
                                        <div className="flex flex-col items-center gap-1">
                                          <input 
                                            type="text"
                                            value={testName}
                                            onChange={(e) => updateMarkColumnHeader(testName, date, e.target.value, date)}
                                            className="text-[10px] font-bold bg-transparent border-none p-0 focus:ring-0 text-center w-full"
                                          />
                                          <input 
                                            type="date"
                                            value={date}
                                            onChange={(e) => updateMarkColumnHeader(testName, date, testName, e.target.value)}
                                            className="text-[9px] opacity-40 bg-transparent border-none p-0 focus:ring-0 text-center w-full"
                                          />
                                        </div>
                                      ) : (
                                        <>
                                          <span className="truncate max-w-[100px]">{testName}</span>
                                          <span className="text-[9px] opacity-40">{new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                                        </>
                                      )}
                                      {isAdmin && (
                                        <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-1 -right-1">
                                          <button 
                                            onClick={() => deleteMarkColumn(testName, date)}
                                            className="p-1 bg-red-500 text-white rounded-full"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </th>
                                );
                              })}
                            <th className="px-6 py-4 text-center text-xs font-semibold text-[#5A5A40] uppercase tracking-wider min-w-[100px]">
                              Overall %
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/5">
                          {selectedClass.students
                            .filter(s => s.name.toLowerCase().includes(searchQuery.toLowerCase()) || s.rollNo.toLowerCase().includes(searchQuery.toLowerCase()))
                            .map((student) => {
                             const studentMarks = (selectedClass.marks || []).filter(m => m.studentId === student.id);
                             const totalScore = studentMarks.reduce((acc, m) => acc + m.score, 0);
                             const totalMax = studentMarks.reduce((acc, m) => acc + m.maxScore, 0);
                             const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;

                             return (
                               <tr key={student.id} className="hover:bg-gray-50/50 transition-colors">
                                 <td className="bg-white px-6 py-4 border-r border-black/5">
                                   <div className="flex flex-col">
                                     {isAdmin ? (
                                       <>
                                         <input 
                                           type="text"
                                           value={student.name}
                                           onChange={(e) => updateStudentField(student.id, 'name', e.target.value)}
                                           className="text-sm font-medium text-[#1A1A1A] bg-transparent border-none p-0 focus:ring-0"
                                         />
                                         <input 
                                           type="text"
                                           value={student.rollNo}
                                           onChange={(e) => updateStudentField(student.id, 'rollNo', e.target.value)}
                                           className="text-xs text-gray-400 font-mono bg-transparent border-none p-0 focus:ring-0"
                                         />
                                       </>
                                     ) : (
                                       <>
                                         <span className="text-sm font-medium text-[#1A1A1A]">{student.name}</span>
                                         <span className="text-xs text-gray-400 font-mono">{student.rollNo}</span>
                                       </>
                                     )}
                                   </div>
                                 </td>
                                 {Array.from(new Set((selectedClass.marks || []).map(m => `${m.testName}|${m.date}`)))
                                   .map(key => {
                                     const [testName, date] = key.split('|');
                                     const record = studentMarks.find(m => m.testName === testName && m.date === date);
                                     return (
                                       <td key={key} className="px-4 py-4 text-center border-r border-black/5">
                                         {isAdmin ? (
                                           <input
                                             type="number"
                                             value={record?.score || 0}
                                             onChange={(e) => updateMark(student.id, testName, date, Number(e.target.value), record?.maxScore || 100)}
                                             className="w-16 text-center text-sm font-bold bg-[#F5F5F0] border-none rounded-lg focus:ring-2 focus:ring-[#5A5A40]/20"
                                           />
                                         ) : (
                                           <span className="text-sm font-bold">{record?.score || 0}</span>
                                         )}
                                       </td>
                                     );
                                   })}
                                <td className="px-6 py-4">
                                  <div className="flex flex-col items-center gap-1">
                                    <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                                      <div 
                                        className={cn(
                                          "h-full transition-all duration-500",
                                          percentage > 75 ? "bg-emerald-500" : percentage > 50 ? "bg-amber-500" : "bg-red-500"
                                        )}
                                        style={{ width: `${percentage}%` }}
                                      />
                                    </div>
                                    <span className="text-[10px] font-bold text-gray-500">{percentage}%</span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'students' && (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <h2 className="text-2xl font-serif text-[#1A1A1A]">Student Database</h2>
                    {selectedClass && (
                      <span className="px-3 py-1 bg-[#F5F5F0] text-[#5A5A40] rounded-full text-xs font-bold uppercase tracking-wider">
                        {selectedClass.name}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 max-w-md relative">
                    <input
                      type="text"
                      placeholder="Search database..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 rounded-xl border border-black/10 text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                    />
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                      <Search className="w-4 h-4" />
                    </div>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          const colName = prompt("Enter column name:");
                          if (colName) addCustomColumn(colName);
                        }}
                        className="flex items-center gap-2 px-4 py-2 bg-white border border-black/10 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        Add Column
                      </button>
                      <button
                        onClick={() => setIsBulkAdding(!isBulkAdding)}
                        className="flex items-center gap-2 px-4 py-2 bg-white border border-black/10 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
                      >
                        <Users className="w-4 h-4" />
                        Bulk Import
                      </button>
                      <button
                        onClick={() => addStudent("New Student", `R${(selectedClass?.students.length || 0) + 1}`)}
                        className="flex items-center gap-2 px-4 py-2 bg-[#5A5A40] text-white rounded-lg text-sm font-medium hover:bg-[#4A4A30] transition-colors"
                      >
                        <UserPlus className="w-4 h-4" />
                        Add Student
                      </button>
                    </div>
                  )}
                </div>

                {isBulkAdding && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="bg-white p-6 rounded-2xl border border-black/5 shadow-sm space-y-4"
                  >
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Paste Student List (Name, Roll No)</label>
                      <textarea
                        rows={6}
                        placeholder="John Doe, 101&#10;Jane Smith, 102&#10;..."
                        value={bulkStudentInput}
                        onChange={(e) => setBulkStudentInput(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl border border-black/10 focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20 font-mono text-sm"
                      />
                    </div>
                    <div className="flex justify-end gap-3">
                      <button
                        onClick={() => setIsBulkAdding(false)}
                        className="px-4 py-2 text-gray-500 hover:text-gray-700"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={bulkAddStudents}
                        className="px-6 py-2 bg-[#5A5A40] text-white rounded-lg font-medium"
                      >
                        Import Students
                      </button>
                    </div>
                  </motion.div>
                )}

                {!selectedClass ? (
                  <div className="bg-white rounded-2xl border border-dashed border-black/10 p-12 text-center">
                    <p className="text-gray-500">Please select or create a class first.</p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-black/5 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="bg-[#F5F5F0] border-b border-black/5">
                            <th className="px-6 py-4 text-left text-[10px] font-bold uppercase tracking-widest opacity-40">
                              <div className="flex items-center gap-2 cursor-pointer hover:opacity-100" onClick={() => setSortConfig({ key: 'name', direction: sortConfig?.key === 'name' && sortConfig.direction === 'asc' ? 'desc' : 'asc' })}>
                                Name
                                <ArrowUpDown size={12} />
                              </div>
                            </th>
                            <th className="px-6 py-4 text-left text-[10px] font-bold uppercase tracking-widest opacity-40">
                              <div className="flex items-center gap-2 cursor-pointer hover:opacity-100" onClick={() => setSortConfig({ key: 'rollNo', direction: sortConfig?.key === 'rollNo' && sortConfig.direction === 'asc' ? 'desc' : 'asc' })}>
                                Roll No
                                <ArrowUpDown size={12} />
                              </div>
                            </th>
                            {(selectedClass.customColumns || []).map(col => (
                              <th key={col} className="px-6 py-4 text-left text-[10px] font-bold uppercase tracking-widest opacity-40 group relative">
                                <div className="flex items-center gap-2 cursor-pointer hover:opacity-100" onClick={() => setSortConfig({ key: col, direction: sortConfig?.key === col && sortConfig.direction === 'asc' ? 'desc' : 'asc' })}>
                                  {col}
                                  <ArrowUpDown size={12} />
                                </div>
                                {isAdmin && (
                                  <button 
                                    onClick={() => deleteCustomColumn(col)}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-600 transition-all"
                                  >
                                    <X size={12} />
                                  </button>
                                )}
                              </th>
                            ))}
                            <th className="px-6 py-4 text-right text-[10px] font-bold uppercase tracking-widest opacity-40">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/5">
                          {sortedStudents.map((student) => (
                            <tr key={student.id} className="hover:bg-gray-50/50 transition-colors group">
                              <td className="px-6 py-4">
                                {isAdmin ? (
                                  <input 
                                    type="text"
                                    value={student.name}
                                    onChange={(e) => updateStudentField(student.id, 'name', e.target.value)}
                                    className="w-full bg-transparent border-none p-0 text-sm font-medium focus:ring-0"
                                  />
                                ) : (
                                  <span className="text-sm font-medium">{student.name}</span>
                                )}
                              </td>
                              <td className="px-6 py-4">
                                {isAdmin ? (
                                  <input 
                                    type="text"
                                    value={student.rollNo}
                                    onChange={(e) => updateStudentField(student.id, 'rollNo', e.target.value)}
                                    className="w-full bg-transparent border-none p-0 text-sm font-mono opacity-60 focus:ring-0"
                                  />
                                ) : (
                                  <span className="text-sm font-mono opacity-60">{student.rollNo}</span>
                                )}
                              </td>
                              {(selectedClass.customColumns || []).map(col => (
                                <td key={col} className="px-6 py-4">
                                  {isAdmin ? (
                                    <input 
                                      type="text"
                                      value={student.customFields?.[col] || ''}
                                      onChange={(e) => updateStudentField(student.id, col, e.target.value)}
                                      className="w-full bg-transparent border-none p-0 text-sm focus:ring-0"
                                      placeholder="..."
                                    />
                                  ) : (
                                    <span className="text-sm">{student.customFields?.[col] || '-'}</span>
                                  )}
                                </td>
                              ))}
                              <td className="px-6 py-4 text-right">
                                <div className="flex justify-end gap-2">
                                  <button
                                    onClick={() => setViewingStudentId(student.id)}
                                    className="p-1.5 text-gray-400 hover:text-[#5A5A40] rounded-lg transition-all"
                                  >
                                    <ArrowRightLeft className="w-4 h-4" />
                                  </button>
                                  {isAdmin && (
                                    <button
                                      onClick={() => deleteStudent(student.id)}
                                      className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg transition-all opacity-0 group-hover:opacity-100"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                          {isAdmin && (
                            <tr>
                              <td colSpan={3 + (selectedClass.customColumns?.length || 0)} className="px-6 py-4">
                                <button 
                                  onClick={() => addStudent("New Student", `R${(selectedClass?.students.length || 0) + 1}`)}
                                  className="w-full py-2 border-2 border-dashed border-black/5 rounded-xl text-xs font-bold uppercase tracking-widest opacity-40 hover:opacity-100 hover:border-[#5A5A40]/30 transition-all flex items-center justify-center gap-2"
                                >
                                  <Plus size={14} />
                                  Add Row
                                </button>
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'notes' && (
              <div className="space-y-8">
                <div className="flex justify-between items-end">
                  <div>
                    <h2 className="text-4xl font-serif italic mb-2">Study Notes</h2>
                    <p className="text-sm opacity-50">Collaborative academic drafting environment.</p>
                  </div>
                  <div className="flex gap-2">
                  </div>
                </div>

                <div className="bg-white border border-[#1A1A1A]/10 rounded-3xl overflow-hidden shadow-[0px_4px_20px_rgba(0,0,0,0.05)] flex flex-col min-h-[600px]">
                  <div 
                    className="flex-1 quill-container"
                    onPaste={(e) => {
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      for (let i = 0; i < items.length; i++) {
                        if (items[i].type.indexOf('image') !== -1 || items[i].type.indexOf('video') !== -1) {
                          const file = items[i].getAsFile();
                          if (file) {
                            const reader = new FileReader();
                            reader.onload = (event) => {
                              const base64 = event.target?.result as string;
                              const type = file.type.split('/')[0] as 'image' | 'video';
                              insertMedia(base64, type);
                            };
                            reader.readAsDataURL(file);
                          }
                        }
                      }
                    }}
                  >
                    <ReactQuill 
                      theme="snow" 
                      value={text} 
                      onChange={handleTextChange}
                      readOnly={!isAdmin}
                      placeholder={isAdmin ? "Start drafting your academic notes here..." : "No notes available yet."}
                      modules={{
                        toolbar: isAdmin ? [
                          [{ 'header': [1, 2, 3, false] }],
                          ['bold', 'italic', 'underline', 'strike'],
                          [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                          [{ 'color': [] }, { 'background': [] }],
                          ['link', 'image', 'video'],
                          ['clean']
                        ] : false,
                        clipboard: { matchVisual: false }
                      }}
                      formats={[
                        'header', 'bold', 'italic', 'underline', 'strike',
                        'list', 'bullet', 'link', 'image', 'video', 'color', 'background'
                      ]}
                      className="h-full"
                    />
                  </div>
                  <div className="p-3 bg-[#F5F5F0] border-t border-[#1A1A1A]/5 flex justify-between items-center">
                    <p className="text-[9px] font-mono uppercase opacity-40">Academic editor: Auto-syncing to all devices</p>
                    <div className="flex gap-2">
                      <ImageIcon size={12} className="opacity-20" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'material' && (
              <div className="space-y-8">
                <div className="flex justify-between items-end">
                  <div>
                    <h2 className="text-4xl font-serif italic mb-2">Material</h2>
                    <p className="text-sm opacity-50">Shared academic resources and documents.</p>
                  </div>
                  {isAdmin && (
                    <button onClick={() => fileInputRef.current?.click()} className="px-6 py-2 bg-[#1A1A1A] text-[#F5F5F0] rounded-full text-xs font-bold uppercase tracking-widest">Upload Resource</button>
                  )}
                  <input type="file" ref={fileInputRef} onChange={handleFileUpload} multiple className="hidden" />
                </div>

                {isAdmin && (
                  <div onDragOver={(e) => e.preventDefault()} onDrop={handleFileUpload} onClick={() => fileInputRef.current?.click()} className={`relative border-2 border-dashed border-[#1A1A1A]/20 rounded-3xl p-12 flex flex-col items-center justify-center transition-all cursor-pointer group bg-white/30 ${isUploading ? "bg-white/50 pointer-events-none" : "hover:bg-white/50"}`}>
                    <div className="w-16 h-16 bg-[#5A5A40] text-white rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                      {isUploading ? <Loader2 className="animate-spin" size={24} /> : <Upload size={24} />}
                    </div>
                    <h3 className="text-xl font-serif italic mb-1">{isUploading ? 'Uploading Resources...' : 'Drop academic materials here'}</h3>
                    <p className="text-sm opacity-50">PDFs, Images, Documents, and more</p>
                  </div>
                )}

                <div className="bg-white border border-[#1A1A1A]/10 rounded-3xl overflow-hidden shadow-sm">
                  <div className="border-b border-[#1A1A1A]/5 p-6 flex justify-between items-center bg-[#F5F5F0]/50">
                    <div className="flex items-center gap-3">
                      <button onClick={selectAll} className="w-5 h-5 border border-[#1A1A1A]/20 rounded flex items-center justify-center transition-colors">
                        {selectedFiles.length === files.length && files.length > 0 && <Check size={14} />}
                      </button>
                      <h2 className="font-serif italic text-lg text-[#1A1A1A]/80">Shared Resources</h2>
                    </div>
                    <div className="flex items-center gap-3">
                      {isAdmin && selectedFiles.length > 0 && (
                        <button onClick={deleteSelected} className="flex items-center gap-1.5 px-3 py-1 bg-red-500 text-white rounded-full text-[10px] font-bold hover:bg-red-600 transition-colors">
                          <Trash2 size={12} /> REMOVE ({selectedFiles.length})
                        </button>
                      )}
                      <span className="text-[10px] font-mono bg-[#1A1A1A] text-white px-2 py-0.5 rounded">{files.length} ITEMS</span>
                    </div>
                  </div>

                  <div className="divide-y divide-[#1A1A1A]/5 max-h-[600px] overflow-y-auto">
                    {files.length === 0 ? (
                      <div className="p-20 text-center">
                        <div className="w-16 h-16 bg-[#F5F5F0] rounded-full flex items-center justify-center mx-auto mb-4">
                          <Layers size={24} className="opacity-20" />
                        </div>
                        <p className="text-sm opacity-40 italic">No resources shared yet.</p>
                      </div>
                    ) : (
                      files.map((file) => (
                        <div key={file.id} className={clsx(
                          "p-4 md:p-6 flex items-center gap-4 transition-colors group",
                          selectedFiles.includes(file.id) ? "bg-[#F5F5F0]" : "hover:bg-[#F5F5F0]/30"
                        )}>
                          <button 
                            onClick={() => toggleSelect(file.id)}
                            className={clsx(
                              "w-5 h-5 border rounded flex items-center justify-center transition-colors shrink-0",
                              selectedFiles.includes(file.id) ? "bg-[#1A1A1A] border-[#1A1A1A] text-white" : "border-[#1A1A1A]/20"
                            )}
                          >
                            {selectedFiles.includes(file.id) && <Check size={12} />}
                          </button>
                          
                          <div className="w-10 h-10 bg-[#F5F5F0] rounded-lg flex items-center justify-center shrink-0">
                            <File size={20} className="opacity-40" />
                          </div>

                          <div className="flex-1 min-w-0">
                            <h4 className="text-sm font-medium truncate">{file.name}</h4>
                            <div className="flex items-center gap-3 mt-1">
                              <span className="text-[10px] font-mono opacity-40 uppercase">{formatSize(file.size)}</span>
                              <span className="text-[10px] font-mono opacity-40 uppercase">•</span>
                              <span className="text-[10px] font-mono opacity-40 uppercase">{new Date(file.timestamp).toLocaleTimeString()}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <a 
                              href={`/api/download/${bridgeId}/${file.id}`} 
                              download={file.name}
                              className="p-2 hover:bg-[#1A1A1A] hover:text-[#F5F5F0] rounded-lg transition-all"
                            >
                              <Download size={16} />
                            </a>
                            {isAdmin && (
                              <button 
                                onClick={() => {
                                  setFiles(files.filter(f => f.id !== file.id));
                                  fetch(`/api/delete/${bridgeId}/${file.id}`, { method: 'DELETE' });
                                }}
                                className="p-2 hover:bg-red-500 hover:text-white rounded-lg transition-all opacity-0 group-hover:opacity-100"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
            {activeTab === 'presets' && (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-4xl font-serif italic mb-2">Presets Database</h2>
                    <p className="text-sm opacity-50">Full-featured spreadsheet for custom data management.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button 
                      onClick={() => {
                        const newId = `col_${Date.now()}`;
                        setSpreadsheetData(prev => ({
                          ...prev,
                          headers: [...prev.headers, { id: newId, title: 'NEW COLUMN', width: 150 }]
                        }));
                      }}
                      className="px-4 py-2 bg-[#5A5A40] text-white rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-[#4A4A30] transition-all flex items-center gap-2"
                    >
                      <Plus size={14} />
                      Add Column
                    </button>
                    <button 
                      onClick={() => {
                        const newRow = { id: uuidv4() };
                        spreadsheetData.headers.forEach(h => newRow[h.id] = '');
                        setSpreadsheetData(prev => ({
                          ...prev,
                          rows: [...prev.rows, newRow]
                        }));
                      }}
                      className="px-4 py-2 bg-[#1A1A1A] text-white rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-black transition-all flex items-center gap-2"
                    >
                      <Plus size={14} />
                      Add Row
                    </button>
                    <button 
                      onClick={() => {
                        const csv = [
                          spreadsheetData.headers.map(h => h.title).join(','),
                          ...spreadsheetData.rows.map(r => spreadsheetData.headers.map(h => `"${r[h.id] || ''}"`).join(','))
                        ].join('\n');
                        const blob = new Blob([csv], { type: 'text/csv' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'database_export.csv';
                        a.click();
                      }}
                      className="px-4 py-2 bg-white border border-black/10 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-gray-50 transition-all flex items-center gap-2"
                    >
                      <Download size={14} />
                      Export CSV
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-3xl border border-black/10 overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="bg-[#F5F5F0] border-b border-black/10">
                          {spreadsheetData.headers.map((header, idx) => (
                            <th 
                              key={header.id}
                              style={{ 
                                minWidth: header.width,
                                position: idx < spreadsheetFreeze ? 'sticky' : 'relative',
                                left: idx < spreadsheetFreeze ? (idx === 0 ? 0 : spreadsheetData.headers[idx-1].width) : 'auto',
                                zIndex: idx < spreadsheetFreeze ? 20 : 10,
                                backgroundColor: '#F5F5F0'
                              }}
                              className="px-4 py-3 text-left font-bold text-[10px] uppercase tracking-widest text-[#5A5A40] group"
                            >
                              <div className="flex items-center justify-between">
                                <input 
                                  value={header.title}
                                  onChange={(e) => {
                                    const newHeaders = [...spreadsheetData.headers];
                                    newHeaders[idx].title = e.target.value;
                                    setSpreadsheetData(prev => ({ ...prev, headers: newHeaders }));
                                  }}
                                  className="bg-transparent border-none focus:ring-0 font-bold w-full p-0"
                                />
                                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <button 
                                    onClick={() => {
                                      setSpreadsheetSort({ 
                                        col: header.id, 
                                        dir: spreadsheetSort?.col === header.id && spreadsheetSort.dir === 'asc' ? 'desc' : 'asc' 
                                      });
                                    }}
                                    className="p-1 hover:bg-black/5 rounded"
                                  >
                                    <ArrowUpDown size={10} />
                                  </button>
                                  {spreadsheetData.headers.length > 1 && (
                                    <button 
                                      onClick={() => {
                                        setSpreadsheetData(prev => ({
                                          ...prev,
                                          headers: prev.headers.filter(h => h.id !== header.id),
                                          rows: prev.rows.map(r => {
                                            const { [header.id]: _, ...rest } = r;
                                            return rest;
                                          })
                                        }));
                                      }}
                                      className="p-1 hover:bg-red-50 rounded text-red-500"
                                    >
                                      <Trash2 size={10} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </th>
                          ))}
                          <th className="px-4 py-3 w-10"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {spreadsheetData.rows
                          .sort((a, b) => {
                            if (!spreadsheetSort) return 0;
                            const valA = a[spreadsheetSort.col] || '';
                            const valB = b[spreadsheetSort.col] || '';
                            return spreadsheetSort.dir === 'asc' 
                              ? valA.toString().localeCompare(valB.toString())
                              : valB.toString().localeCompare(valA.toString());
                          })
                          .map((row, rowIdx) => (
                            <tr key={row.id} className="border-b border-black/5 hover:bg-black/[0.02] transition-colors group">
                              {spreadsheetData.headers.map((header, colIdx) => (
                                <td 
                                  key={header.id}
                                  style={{ 
                                    position: colIdx < spreadsheetFreeze ? 'sticky' : 'relative',
                                    left: colIdx < spreadsheetFreeze ? (colIdx === 0 ? 0 : spreadsheetData.headers[colIdx-1].width) : 'auto',
                                    zIndex: colIdx < spreadsheetFreeze ? 15 : 5,
                                    backgroundColor: colIdx < spreadsheetFreeze ? 'white' : 'transparent'
                                  }}
                                  className="px-4 py-2"
                                >
                                  <input 
                                    value={row[header.id] || ''}
                                    onChange={(e) => {
                                      const newRows = [...spreadsheetData.rows];
                                      const actualIdx = newRows.findIndex(r => r.id === row.id);
                                      newRows[actualIdx][header.id] = e.target.value;
                                      setSpreadsheetData(prev => ({ ...prev, rows: newRows }));
                                    }}
                                    className="w-full bg-transparent border-none focus:ring-0 p-0 text-sm"
                                  />
                                </td>
                              ))}
                              <td className="px-4 py-2 text-right">
                                <button 
                                  onClick={() => {
                                    setSpreadsheetData(prev => ({
                                      ...prev,
                                      rows: prev.rows.filter(r => r.id !== row.id)
                                    }));
                                  }}
                                  className="p-1 text-red-500 opacity-0 group-hover:opacity-100 hover:bg-red-50 rounded transition-all"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="bg-[#F5F5F0] px-4 py-2 border-t border-black/10 flex items-center justify-between text-[10px] font-bold uppercase tracking-widest opacity-40">
                    <div className="flex items-center gap-4">
                      <span>Rows: {spreadsheetData.rows.length}</span>
                      <span>Columns: {spreadsheetData.headers.length}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span>Freeze Columns:</span>
                      <select 
                        value={spreadsheetFreeze}
                        onChange={(e) => setSpreadsheetFreeze(Number(e.target.value))}
                        className="bg-transparent border-none focus:ring-0 p-0 text-[10px] font-bold"
                      >
                        {[0, 1, 2, 3].map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'presets' && (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-4xl font-serif italic mb-2">Presets Database</h2>
                    <p className="text-sm opacity-50">Excel-style spreadsheet with bulk actions and custom grid.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button 
                      onClick={() => setIsNewSpreadsheetModalOpen(true)}
                      className="px-4 py-2 bg-[#5A5A40] text-white rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-[#4A4A30] transition-all flex items-center gap-2"
                    >
                      <Grid size={14} />
                      New Sheet
                    </button>
                    <button 
                      onClick={() => {
                        const newId = `col_${Date.now()}`;
                        setSpreadsheetData(prev => ({
                          ...prev,
                          headers: [...prev.headers, { id: newId, title: 'NEW COLUMN', width: 150 }]
                        }));
                      }}
                      className="px-4 py-2 bg-white border border-black/10 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-gray-50 transition-all flex items-center gap-2"
                    >
                      <Plus size={14} />
                      Add Column
                    </button>
                    <button 
                      onClick={() => {
                        const newRow = { id: uuidv4() };
                        spreadsheetData.headers.forEach(h => newRow[h.id] = '');
                        setSpreadsheetData(prev => ({
                          ...prev,
                          rows: [...prev.rows, newRow]
                        }));
                      }}
                      className="px-4 py-2 bg-[#1A1A1A] text-white rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-black transition-all flex items-center gap-2"
                    >
                      <Plus size={14} />
                      Add Row
                    </button>
                    {(selectedSpreadsheetRows.size > 0 || selectedSpreadsheetCols.size > 0) && (
                      <>
                        <button 
                          onClick={() => {
                            setSelectedSpreadsheetRows(new Set());
                            setSelectedSpreadsheetCols(new Set());
                          }}
                          className="px-4 py-2 bg-white border border-black/10 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-gray-50 transition-all"
                        >
                          Clear Selection
                        </button>
                        <button 
                          onClick={() => {
                          if (selectedSpreadsheetRows.size > 0) {
                            setSpreadsheetData(prev => ({
                              ...prev,
                              rows: prev.rows.filter(r => !selectedSpreadsheetRows.has(r.id))
                            }));
                            setSelectedSpreadsheetRows(new Set());
                          }
                          if (selectedSpreadsheetCols.size > 0) {
                            setSpreadsheetData(prev => ({
                              ...prev,
                              headers: prev.headers.filter(h => !selectedSpreadsheetCols.has(h.id)),
                              rows: prev.rows.map(r => {
                                const newRow = { ...r };
                                selectedSpreadsheetCols.forEach(colId => delete newRow[colId]);
                                return newRow;
                              })
                            }));
                            setSelectedSpreadsheetCols(new Set());
                          }
                        }}
                        className="px-4 py-2 bg-red-500 text-white rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-red-600 transition-all flex items-center gap-2"
                      >
                        <Trash2 size={14} />
                        Delete Selected
                      </button>
                    </>
                  )}
                    <button 
                      onClick={() => {
                        const csv = [
                          spreadsheetData.headers.map(h => h.title).join(','),
                          ...spreadsheetData.rows.map(r => spreadsheetData.headers.map(h => `"${r[h.id] || ''}"`).join(','))
                        ].join('\n');
                        const blob = new Blob([csv], { type: 'text/csv' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'database_export.csv';
                        a.click();
                      }}
                      className="px-4 py-2 bg-white border border-black/10 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-gray-50 transition-all flex items-center gap-2"
                    >
                      <Download size={14} />
                      Export CSV
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-3xl border border-black/10 overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm border-hidden">
                      <thead>
                        <tr className="bg-[#F5F5F0]">
                          <th className="border border-gray-300 px-2 py-3 w-10 text-center text-[8px] text-gray-400 font-mono bg-[#F5F5F0] sticky left-0 z-30">
                            <input 
                              type="checkbox"
                              checked={selectedSpreadsheetRows.size === spreadsheetData.rows.length && spreadsheetData.rows.length > 0}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedSpreadsheetRows(new Set(spreadsheetData.rows.map(r => r.id)));
                                } else {
                                  setSelectedSpreadsheetRows(new Set());
                                }
                              }}
                              className="rounded border-gray-300 text-[#5A5A40] focus:ring-[#5A5A40]"
                            />
                          </th>
                          {spreadsheetData.headers.map((header, idx) => (
                            <th 
                              key={header.id}
                              style={{ 
                                minWidth: header.width,
                                position: idx < spreadsheetFreeze ? 'sticky' : 'relative',
                                left: idx < spreadsheetFreeze ? (idx === 0 ? 40 : 40 + spreadsheetData.headers.slice(0, idx).reduce((acc, h) => acc + h.width, 0)) : 'auto',
                                zIndex: idx < spreadsheetFreeze ? 20 : 10,
                                backgroundColor: selectedSpreadsheetCols.has(header.id) ? '#E5E5E0' : '#F5F5F0'
                              }}
                              className={cn(
                                "border border-gray-300 px-4 py-3 text-left font-bold text-[10px] uppercase tracking-widest text-[#5A5A40] group transition-colors",
                                selectedSpreadsheetCols.has(header.id) && "bg-[#E5E5E0]"
                              )}
                            >
                              <div className="flex items-center gap-2">
                                <input 
                                  type="checkbox"
                                  checked={selectedSpreadsheetCols.has(header.id)}
                                  onChange={(e) => {
                                    const next = new Set(selectedSpreadsheetCols);
                                    if (e.target.checked) next.add(header.id);
                                    else next.delete(header.id);
                                    setSelectedSpreadsheetCols(next);
                                  }}
                                  className="rounded border-gray-300 text-[#5A5A40] focus:ring-[#5A5A40]"
                                />
                                <input 
                                  value={header.title}
                                  onChange={(e) => {
                                    const newHeaders = [...spreadsheetData.headers];
                                    newHeaders[idx].title = e.target.value;
                                    setSpreadsheetData(prev => ({ ...prev, headers: newHeaders }));
                                  }}
                                  className="bg-transparent border-none focus:ring-0 font-bold w-full p-0 text-[10px]"
                                />
                                <button 
                                  onClick={() => {
                                    setSpreadsheetSort({ 
                                      col: header.id, 
                                      dir: spreadsheetSort?.col === header.id && spreadsheetSort.dir === 'asc' ? 'desc' : 'asc' 
                                    });
                                  }}
                                  className="p-1 hover:bg-black/5 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  <ArrowUpDown size={10} />
                                </button>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {spreadsheetData.rows
                          .sort((a, b) => {
                            if (!spreadsheetSort) return 0;
                            const valA = a[spreadsheetSort.col] || '';
                            const valB = b[spreadsheetSort.col] || '';
                            return spreadsheetSort.dir === 'asc' 
                              ? valA.toString().localeCompare(valB.toString())
                              : valB.toString().localeCompare(valA.toString());
                          })
                          .map((row, rowIdx) => (
                            <tr key={row.id} className={cn(
                              "hover:bg-black/[0.02] transition-colors group",
                              selectedSpreadsheetRows.has(row.id) && "bg-black/[0.05]"
                            )}>
                              <td className="border border-gray-300 px-2 py-2 text-center bg-[#F5F5F0]/50 sticky left-0 z-10">
                                <div className="flex items-center justify-center gap-2">
                                  <span className="text-[8px] text-gray-300 font-mono w-4">{rowIdx + 1}</span>
                                  <input 
                                    type="checkbox"
                                    checked={selectedSpreadsheetRows.has(row.id)}
                                    onChange={(e) => {
                                      const next = new Set(selectedSpreadsheetRows);
                                      if (e.target.checked) next.add(row.id);
                                      else next.delete(row.id);
                                      setSelectedSpreadsheetRows(next);
                                    }}
                                    className="rounded border-gray-300 text-[#5A5A40] focus:ring-[#5A5A40]"
                                  />
                                </div>
                              </td>
                              {spreadsheetData.headers.map((header, colIdx) => (
                                <td 
                                  key={header.id}
                                  style={{ 
                                    position: colIdx < spreadsheetFreeze ? 'sticky' : 'relative',
                                    left: colIdx < spreadsheetFreeze ? (colIdx === 0 ? 40 : 40 + spreadsheetData.headers.slice(0, colIdx).reduce((acc, h) => acc + h.width, 0)) : 'auto',
                                    zIndex: colIdx < spreadsheetFreeze ? 15 : 5,
                                    backgroundColor: colIdx < spreadsheetFreeze ? (selectedSpreadsheetRows.has(row.id) ? '#F0F0F0' : 'white') : (selectedSpreadsheetRows.has(row.id) ? '#F9F9F9' : 'transparent')
                                  }}
                                  className={cn(
                                    "border border-gray-300 px-4 py-2 transition-colors",
                                    selectedSpreadsheetCols.has(header.id) && "bg-black/[0.03]"
                                  )}
                                >
                                  <input 
                                    value={row[header.id] || ''}
                                    onChange={(e) => {
                                      const newRows = [...spreadsheetData.rows];
                                      const actualIdx = newRows.findIndex(r => r.id === row.id);
                                      newRows[actualIdx][header.id] = e.target.value;
                                      setSpreadsheetData(prev => ({ ...prev, rows: newRows }));
                                    }}
                                    className="w-full bg-transparent border-none focus:ring-0 p-0 text-sm"
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="bg-[#F5F5F0] px-4 py-2 border-t border-black/10 flex items-center justify-between text-[10px] font-bold uppercase tracking-widest opacity-40">
                    <div className="flex items-center gap-4">
                      <span>Rows: {spreadsheetData.rows.length}</span>
                      <span>Columns: {spreadsheetData.headers.length}</span>
                      {selectedSpreadsheetRows.size > 0 && <span>Selected Rows: {selectedSpreadsheetRows.size}</span>}
                      {selectedSpreadsheetCols.size > 0 && <span>Selected Cols: {selectedSpreadsheetCols.size}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span>Freeze Columns:</span>
                      <select 
                        value={spreadsheetFreeze}
                        onChange={(e) => setSpreadsheetFreeze(Number(e.target.value))}
                        className="bg-transparent border-none focus:ring-0 p-0 text-[10px] font-bold"
                      >
                        {[0, 1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {isNewSpreadsheetModalOpen && (
              <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl"
                >
                  <div className="p-8">
                    <div className="flex justify-between items-start mb-6">
                      <div>
                        <h3 className="text-2xl font-serif italic">New Spreadsheet</h3>
                        <p className="text-sm opacity-50">Initialize a blank grid.</p>
                      </div>
                      <button onClick={() => setIsNewSpreadsheetModalOpen(false)} className="p-2 hover:bg-black/5 rounded-full transition-all">
                        <X size={20} />
                      </button>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-widest opacity-40 mb-2">Number of Rows</label>
                        <input 
                          type="number"
                          value={newSpreadsheetConfig.rows}
                          onChange={(e) => setNewSpreadsheetConfig(prev => ({ ...prev, rows: parseInt(e.target.value) || 0 }))}
                          className="w-full bg-[#F5F5F0] border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5A5A40] transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-widest opacity-40 mb-2">Number of Columns</label>
                        <input 
                          type="number"
                          value={newSpreadsheetConfig.cols}
                          onChange={(e) => setNewSpreadsheetConfig(prev => ({ ...prev, cols: parseInt(e.target.value) || 0 }))}
                          className="w-full bg-[#F5F5F0] border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5A5A40] transition-all"
                        />
                      </div>
                    </div>

                    <div className="flex gap-3 mt-8">
                      <button 
                        onClick={() => setIsNewSpreadsheetModalOpen(false)}
                        className="flex-1 px-6 py-3 border border-black/10 rounded-2xl text-xs font-bold uppercase tracking-widest hover:bg-gray-50 transition-all"
                      >
                        Cancel
                      </button>
                      <button 
                        onClick={() => {
                          const headers = Array.from({ length: newSpreadsheetConfig.cols }, (_, i) => ({
                            id: `col_${i}_${Date.now()}`,
                            title: `COLUMN ${i + 1}`,
                            width: 150
                          }));
                          const rows = Array.from({ length: newSpreadsheetConfig.rows }, () => {
                            const row = { id: uuidv4() };
                            headers.forEach(h => row[h.id] = '');
                            return row;
                          });
                          setSpreadsheetData({ headers, rows });
                          setIsNewSpreadsheetModalOpen(false);
                          setSelectedSpreadsheetRows(new Set());
                          setSelectedSpreadsheetCols(new Set());
                        }}
                        className="flex-1 px-6 py-3 bg-[#1A1A1A] text-white rounded-2xl text-xs font-bold uppercase tracking-widest hover:bg-black transition-all"
                      >
                        Create Sheet
                      </button>
                    </div>
                  </div>
                </motion.div>
              </div>
            )}

            {activeTab === 'analysis' && (
              <div className="space-y-8">
                <div className="flex justify-between items-end">
                  <div>
                    <h2 className="text-4xl font-serif italic mb-2">Academic Analysis</h2>
                    <p className="text-sm opacity-50">Insights and detailed reporting for {selectedClass?.name || 'your class'}.</p>
                  </div>
                  {aiError && (
                    <div className="bg-red-50 border border-red-200 p-4 rounded-xl flex items-center gap-3 text-red-600 max-w-md">
                      <Zap size={20} />
                      <div className="text-xs flex-1">
                        <p className="font-bold uppercase tracking-widest mb-1">AI Error</p>
                        <p>{aiError}</p>
                      </div>
                      <button 
                        onClick={async () => {
                          const ok = await testAIConnection();
                          if (ok) {
                            setAiError(null);
                            alert("AI Connection Test Successful! The service is reachable.");
                          } else {
                            alert("AI Connection Test Failed. Please verify your API key in the environment.");
                          }
                        }}
                        className="px-3 py-1 bg-red-100 hover:bg-red-200 rounded text-[10px] font-bold uppercase"
                      >
                        Test Connection
                      </button>
                    </div>
                  )}
                </div>

                {!selectedClass ? (
                  <div className="bg-white rounded-2xl border border-dashed border-black/10 p-12 text-center">
                    <div className="w-16 h-16 bg-[#F5F5F0] rounded-full flex items-center justify-center mx-auto mb-4">
                      <BarChart3 className="w-8 h-8 text-[#5A5A40]/40" />
                    </div>
                    <h3 className="text-xl font-serif text-[#1A1A1A] mb-2">No Class Selected</h3>
                    <p className="text-gray-500 mb-6">Select or create a class to view academic analysis.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Low Attendance Analysis */}
                    <div className="bg-white border border-[#1A1A1A]/10 rounded-3xl p-6 shadow-sm space-y-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-rose-50 text-rose-600 rounded-lg">
                            <PieChart size={20} />
                          </div>
                          <h3 className="text-lg font-serif italic">Low Attendance Alert</h3>
                        </div>
                        <div className="flex items-center gap-2 bg-[#F5F5F0] px-3 py-1.5 rounded-full border border-black/5">
                          <Filter size={12} className="opacity-40" />
                          <span className="text-[10px] font-bold uppercase tracking-widest opacity-40">Threshold:</span>
                          <input 
                            type="number" 
                            value={attendanceThreshold}
                            onChange={(e) => setAttendanceThreshold(Number(e.target.value))}
                            className="w-12 bg-transparent text-xs font-bold focus:outline-none"
                          />
                          <span className="text-[10px] font-bold opacity-40">%</span>
                        </div>
                      </div>

                      <div className="space-y-4">
                        {selectedClass.students.filter(student => {
                          const studentAttendance = selectedClass.attendance.filter(a => a.studentId === student.id);
                          const activeDates = Array.from(new Set(selectedClass.attendance.map(a => a.date) as string[]))
                            .filter(d => !hiddenColumns.includes(d));
                          const totalClasses = activeDates.length;
                          const presentCount = studentAttendance.filter(a => activeDates.includes(a.date) && a.status === 'present').length;
                          const percentage = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : 0;
                          return percentage < attendanceThreshold;
                        }).length === 0 ? (
                          <div className="py-12 text-center opacity-30 italic text-sm">
                            No students below {attendanceThreshold}% attendance.
                          </div>
                        ) : (
                          <div className="divide-y divide-black/5">
                            {selectedClass.students.filter(student => {
                              const studentAttendance = selectedClass.attendance.filter(a => a.studentId === student.id);
                              const activeDates = Array.from(new Set(selectedClass.attendance.map(a => a.date) as string[]))
                                .filter(d => !hiddenColumns.includes(d));
                              const totalClasses = activeDates.length;
                              const presentCount = studentAttendance.filter(a => activeDates.includes(a.date) && a.status === 'present').length;
                              const percentage = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : 0;
                              return percentage < attendanceThreshold;
                            }).map(student => {
                              const studentAttendance = selectedClass.attendance.filter(a => a.studentId === student.id);
                              const activeDates = Array.from(new Set(selectedClass.attendance.map(a => a.date) as string[]))
                                .filter(d => !hiddenColumns.includes(d));
                              const totalClasses = activeDates.length;
                              const presentCount = studentAttendance.filter(a => activeDates.includes(a.date) && a.status === 'present').length;
                              const percentage = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : 0;
                              
                              return (
                                <div key={student.id} className="py-4 flex items-center justify-between group">
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 bg-[#F5F5F0] rounded-full flex items-center justify-center text-rose-600 font-serif italic text-lg">
                                      {student.name.charAt(0)}
                                    </div>
                                    <div>
                                      <p className="text-sm font-medium">{student.name}</p>
                                      <p className="text-[10px] font-mono opacity-40 uppercase">{student.rollNo}</p>
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <p className={cn(
                                      "text-sm font-bold",
                                      percentage < 50 ? "text-rose-600" : "text-amber-600"
                                    )}>{percentage}%</p>
                                    <p className="text-[9px] font-mono opacity-40 uppercase">{presentCount} / {totalClasses} classes</p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Absence Tracker Analysis */}
                    <div className="bg-white border border-[#1A1A1A]/10 rounded-3xl p-6 shadow-sm space-y-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
                            <Calendar size={20} />
                          </div>
                          <h3 className="text-lg font-serif italic">Absence Tracker</h3>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="text-[9px] font-bold uppercase tracking-widest opacity-40 block mb-1">Start Date</label>
                          <input 
                            type="date" 
                            value={analysisDateRange.start}
                            onChange={(e) => setAnalysisDateRange(prev => ({ ...prev, start: e.target.value }))}
                            className="w-full bg-[#F5F5F0] border border-black/5 p-2.5 rounded-xl text-xs focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] font-bold uppercase tracking-widest opacity-40 block mb-1">End Date</label>
                          <input 
                            type="date" 
                            value={analysisDateRange.end}
                            onChange={(e) => setAnalysisDateRange(prev => ({ ...prev, end: e.target.value }))}
                            className="w-full bg-[#F5F5F0] border border-black/5 p-2.5 rounded-xl text-xs focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="space-y-4">
                        <label className="text-[9px] font-bold uppercase tracking-widest opacity-40 block mb-1">Select Students</label>
                        <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-1">
                          {selectedClass.students.map(student => (
                            <button
                              key={student.id}
                              onClick={() => {
                                setAnalysisSelectedStudentIds(prev => 
                                  prev.includes(student.id) 
                                    ? prev.filter(id => id !== student.id) 
                                    : [...prev, student.id]
                                );
                              }}
                              className={cn(
                                "px-3 py-1.5 rounded-full text-[10px] font-bold transition-all border",
                                analysisSelectedStudentIds.includes(student.id)
                                  ? "bg-[#1A1A1A] text-white border-[#1A1A1A]"
                                  : "bg-white text-gray-400 border-black/10 hover:border-black/30"
                              )}
                            >
                              {student.name}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-4 pt-4 border-t border-black/5">
                        {analysisSelectedStudentIds.length === 0 ? (
                          <div className="py-12 text-center opacity-30 italic text-sm">
                            Select students to view their absent dates in the range.
                          </div>
                        ) : (
                          <div className="space-y-6">
                            {analysisSelectedStudentIds.map(studentId => {
                              const student = selectedClass.students.find(s => s.id === studentId);
                              if (!student) return null;
                              const absentDates = selectedClass.attendance
                                .filter(a => 
                                  a.studentId === studentId && 
                                  a.status === 'absent' && 
                                  a.date >= analysisDateRange.start && 
                                  a.date <= analysisDateRange.end
                                )
                                .map(a => a.date)
                                .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());

                              return (
                                <div key={studentId} className="space-y-2">
                                  <div className="flex justify-between items-center">
                                    <p className="text-xs font-bold uppercase tracking-wider">{student.name}</p>
                                    <span className="text-[10px] font-mono bg-rose-50 text-rose-600 px-2 py-0.5 rounded">
                                      {absentDates.length} Absences
                                    </span>
                                  </div>
                                  {absentDates.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                      {absentDates.map(date => (
                                        <span key={date} className="text-[9px] font-mono bg-[#F5F5F0] px-2 py-1 rounded border border-black/5">
                                          {new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="text-[10px] italic opacity-30">No absences in this range.</p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Marks Analysis */}
                    <div className="bg-white border border-[#1A1A1A]/10 rounded-3xl p-6 shadow-sm space-y-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
                            <BarChart3 size={20} />
                          </div>
                          <h3 className="text-lg font-serif italic">Marks Analysis</h3>
                        </div>
                        <div className="flex items-center gap-2 bg-[#F5F5F0] px-3 py-1.5 rounded-full border border-black/5">
                          <Filter size={12} className="opacity-40" />
                          <select 
                            value={marksAnalysisType}
                            onChange={(e) => setMarksAnalysisType(e.target.value as 'less' | 'greater')}
                            className="bg-transparent text-[10px] font-bold uppercase tracking-widest focus:outline-none"
                          >
                            <option value="less">Less Than</option>
                            <option value="greater">Greater Than</option>
                          </select>
                          <input 
                            type="number" 
                            value={marksThreshold}
                            onChange={(e) => setMarksThreshold(Number(e.target.value))}
                            className="w-12 bg-transparent text-xs font-bold focus:outline-none"
                          />
                          <span className="text-[10px] font-bold opacity-40">%</span>
                        </div>
                      </div>

                      <div className="space-y-4">
                        {selectedClass.students.filter(student => {
                          const studentMarks = (selectedClass.marks || []).filter(m => m.studentId === student.id);
                          const totalScore = studentMarks.reduce((acc, m) => acc + m.score, 0);
                          const totalMax = studentMarks.reduce((acc, m) => acc + m.maxScore, 0);
                          const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;
                          return marksAnalysisType === 'less' ? percentage < marksThreshold : percentage > marksThreshold;
                        }).length === 0 ? (
                          <div className="py-12 text-center opacity-30 italic text-sm">
                            No students found with the specified criteria.
                          </div>
                        ) : (
                          <div className="divide-y divide-black/5">
                            {selectedClass.students.filter(student => {
                              const studentMarks = (selectedClass.marks || []).filter(m => m.studentId === student.id);
                              const totalScore = studentMarks.reduce((acc, m) => acc + m.score, 0);
                              const totalMax = studentMarks.reduce((acc, m) => acc + m.maxScore, 0);
                              const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;
                              return marksAnalysisType === 'less' ? percentage < marksThreshold : percentage > marksThreshold;
                            }).map(student => {
                              const studentMarks = (selectedClass.marks || []).filter(m => m.studentId === student.id);
                              const totalScore = studentMarks.reduce((acc, m) => acc + m.score, 0);
                              const totalMax = studentMarks.reduce((acc, m) => acc + m.maxScore, 0);
                              const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;
                              
                              return (
                                <div key={student.id} className="py-4 flex items-center justify-between group">
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 bg-[#F5F5F0] rounded-full flex items-center justify-center text-emerald-600 font-serif italic text-lg">
                                      {student.name.charAt(0)}
                                    </div>
                                    <div>
                                      <p className="text-sm font-medium">{student.name}</p>
                                      <p className="text-[10px] font-mono opacity-40 uppercase">{student.rollNo}</p>
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <p className={cn(
                                      "text-sm font-bold",
                                      percentage > 75 ? "text-emerald-600" : percentage > 50 ? "text-amber-600" : "text-rose-600"
                                    )}>
                                      {percentage}%
                                    </p>
                                    <p className="text-[10px] opacity-40 font-mono">{totalScore}/{totalMax}</p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* AI Insights */}
                    <div className="lg:col-span-2 bg-gradient-to-br from-[#1A1A1A] to-[#2A2A2A] rounded-3xl p-8 text-white shadow-xl space-y-6 relative overflow-hidden">
                      <div className="absolute top-0 right-0 p-12 opacity-10">
                        <BrainCircuit size={120} />
                      </div>
                      
                      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <div className="p-3 bg-white/10 rounded-2xl backdrop-blur-md">
                            <Sparkles className="text-amber-400" size={24} />
                          </div>
                          <div>
                            <h3 className="text-2xl font-serif italic">AI Academic Insights</h3>
                            <p className="text-xs opacity-50 uppercase tracking-widest">Powered by Gemini AI</p>
                          </div>
                        </div>
                        <button 
                          onClick={handleAIAnalysis}
                          disabled={isAnalyzing}
                          className="px-6 py-3 bg-white text-[#1A1A1A] rounded-xl font-bold text-sm hover:bg-amber-400 transition-all flex items-center gap-2 disabled:opacity-50"
                        >
                          {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <BrainCircuit className="w-4 h-4" />}
                          {aiResult ? 'Re-Analyze Class' : 'Generate Insights'}
                        </button>
                      </div>

                      {aiResult && (
                        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
                          <div className="space-y-6">
                            <div>
                              <h4 className="text-[10px] font-bold uppercase tracking-widest opacity-40 mb-3">Performance Summary</h4>
                              <p className="text-sm leading-relaxed opacity-80">{aiResult.summary}</p>
                            </div>
                            <div>
                              <h4 className="text-[10px] font-bold uppercase tracking-widest opacity-40 mb-3">Recommendations</h4>
                              <ul className="space-y-2">
                                {aiResult.recommendations.map((rec, i) => (
                                  <li key={i} className="text-xs flex gap-2 opacity-80">
                                    <span className="text-amber-400">•</span>
                                    {rec}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                          <div className="space-y-6">
                            <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
                              <h4 className="text-[10px] font-bold uppercase tracking-widest text-emerald-400 mb-3">Top Performers</h4>
                              <div className="flex flex-wrap gap-2">
                                {aiResult.topPerformers.map((name, i) => (
                                  <span key={i} className="px-3 py-1 bg-emerald-500/10 text-emerald-400 rounded-full text-[10px] font-bold border border-emerald-500/20">
                                    {name}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <div className="bg-white/5 p-4 rounded-2xl border border-white/10">
                              <h4 className="text-[10px] font-bold uppercase tracking-widest text-rose-400 mb-3">At-Risk Students</h4>
                              <div className="flex flex-wrap gap-2">
                                {aiResult.atRiskStudents.map((name, i) => (
                                  <span key={i} className="px-3 py-1 bg-rose-500/10 text-rose-400 rounded-full text-[10px] font-bold border border-rose-500/20">
                                    {name}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {!aiResult && !isAnalyzing && (
                        <div className="relative z-10 py-12 text-center opacity-30 italic text-sm">
                          Click the button above to generate AI-powered insights for this class.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      </div>

      <AnimatePresence>
        {isBulkAddingDates && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white w-full max-w-md rounded-3xl p-8 shadow-2xl"
            >
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-serif italic text-[#1A1A1A]">Bulk Add Dates</h2>
                <button onClick={() => setIsBulkAddingDates(false)} className="text-gray-400 hover:text-gray-600">
                  <X size={20} />
                </button>
              </div>
              
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-widest opacity-40 block mb-1">Start Date</label>
                    <input 
                      type="date"
                      value={bulkDateRange.start}
                      onChange={(e) => setBulkDateRange(prev => ({ ...prev, start: e.target.value }))}
                      className="w-full bg-[#F5F5F0] border border-black/5 p-3 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-widest opacity-40 block mb-1">End Date</label>
                    <input 
                      type="date"
                      value={bulkDateRange.end}
                      onChange={(e) => setBulkDateRange(prev => ({ ...prev, end: e.target.value }))}
                      className="w-full bg-[#F5F5F0] border border-black/5 p-3 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest opacity-40 block mb-2">Repeat On</label>
                  <div className="flex flex-wrap gap-2">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, idx) => (
                      <button
                        key={day}
                        onClick={() => {
                          setBulkDateRange(prev => ({
                            ...prev,
                            days: prev.days.includes(idx) ? prev.days.filter(d => d !== idx) : [...prev.days, idx]
                          }));
                        }}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all",
                          bulkDateRange.days.includes(idx) 
                            ? "bg-[#5A5A40] text-white" 
                            : "bg-[#F5F5F0] text-gray-400 hover:bg-gray-200"
                        )}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] opacity-40 mt-2 italic">Leave unselected to add all dates in range.</p>
                </div>

                <button
                  onClick={bulkAddDates}
                  className="w-full py-4 bg-[#5A5A40] text-white rounded-2xl font-medium hover:bg-[#4A4A30] transition-colors mt-4"
                >
                  Generate Dates
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {viewingStudentId && viewingStudent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => (!isAdmin || isStudentViewOnly) ? null : setViewingStudentId(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white w-full max-w-4xl max-h-[90vh] rounded-3xl overflow-hidden shadow-2xl flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="p-8 bg-[#1A1A1A] text-[#F5F5F0] flex justify-between items-start">
                <div className="flex gap-6 items-center">
                  <div className="w-20 h-20 rounded-2xl bg-[#5A5A40] flex items-center justify-center text-3xl font-serif italic">
                    {viewingStudent.name.charAt(0)}
                  </div>
                  <div>
                    <h2 className="text-3xl font-serif italic mb-1">{viewingStudent.name}</h2>
                    <p className="text-xs font-mono opacity-50 uppercase tracking-widest">Roll No: {viewingStudent.rollNo}</p>
                  </div>
                </div>
                {isAdmin && !isStudentViewOnly && (
                  <button 
                    onClick={() => setViewingStudentId(null)}
                    className="p-2 hover:bg-white/10 rounded-full transition-colors"
                  >
                    <X size={24} />
                  </button>
                )}
                {(!isAdmin || isStudentViewOnly) && (
                   <button 
                    onClick={() => setViewingStudentId(null)}
                    className="p-2 hover:bg-white/10 rounded-full transition-colors"
                  >
                    <X size={24} />
                  </button>
                )}
              </div>

              {/* Content */}
              <div className="flex-1 overflow-y-auto p-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left: Details */}
                <div className="lg:col-span-2 space-y-8">
                  <section>
                    <h3 className="text-xs font-bold uppercase tracking-widest opacity-40 mb-4 border-b border-black/5 pb-2">Personal Information</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label className="text-[10px] font-bold uppercase tracking-widest opacity-40 block mb-1">Email Address</label>
                        <input 
                          disabled={!isAdmin || isStudentViewOnly}
                          type="email"
                          value={viewingStudent.email || ''}
                          onChange={(e) => {
                            const updated = classes.map(c => {
                              if (c.id === selectedClassId) {
                                return {
                                  ...c,
                                  students: c.students.map(s => s.id === viewingStudent.id ? { ...s, email: e.target.value } : s)
                                };
                              }
                              return c;
                            });
                            updateClasses(updated);
                          }}
                          placeholder="Not provided"
                          className="w-full bg-[#F5F5F0] border border-black/5 p-3 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20 disabled:opacity-60"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase tracking-widest opacity-40 block mb-1">Phone Number</label>
                        <input 
                          disabled={!isAdmin || isStudentViewOnly}
                          type="tel"
                          value={viewingStudent.phone || ''}
                          onChange={(e) => {
                            const updated = classes.map(c => {
                              if (c.id === selectedClassId) {
                                return {
                                  ...c,
                                  students: c.students.map(s => s.id === viewingStudent.id ? { ...s, phone: e.target.value } : s)
                                };
                              }
                              return c;
                            });
                            updateClasses(updated);
                          }}
                          placeholder="Not provided"
                          className="w-full bg-[#F5F5F0] border border-black/5 p-3 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20 disabled:opacity-60"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase tracking-widest opacity-40 block mb-1">Registration No</label>
                        <input 
                          disabled={!isAdmin || isStudentViewOnly}
                          type="text"
                          value={viewingStudent.regNo || ''}
                          onChange={(e) => {
                            const updated = classes.map(c => {
                              if (c.id === selectedClassId) {
                                return {
                                  ...c,
                                  students: c.students.map(s => s.id === viewingStudent.id ? { ...s, regNo: e.target.value } : s)
                                };
                              }
                              return c;
                            });
                            updateClasses(updated);
                          }}
                          placeholder="Not provided"
                          className="w-full bg-[#F5F5F0] border border-black/5 p-3 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20 disabled:opacity-60"
                        />
                      </div>
                    </div>
                  </section>

                  <section>
                    <div className="flex justify-between items-center mb-4 border-b border-black/5 pb-2">
                      <h3 className="text-xs font-bold uppercase tracking-widest opacity-40">AI Student Feedback</h3>
                      <button 
                        onClick={() => handleGenerateFeedback(viewingStudent)}
                        disabled={isGeneratingFeedback}
                        className="flex items-center gap-2 text-[10px] font-bold text-amber-600 hover:text-amber-700 disabled:opacity-50"
                      >
                        {isGeneratingFeedback ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                        GENERATE FEEDBACK
                      </button>
                    </div>
                    {studentFeedback ? (
                      <div className="bg-amber-50 border border-amber-100 p-4 rounded-2xl relative group">
                        <div className="absolute -top-3 -left-3 p-2 bg-white rounded-xl shadow-sm border border-amber-100">
                          <MessageSquareQuote className="text-amber-500" size={16} />
                        </div>
                        <p className="text-sm italic text-amber-900 leading-relaxed">"{studentFeedback}"</p>
                        <button 
                          onClick={() => setStudentFeedback(null)}
                          className="absolute top-2 right-2 p-1 opacity-0 group-hover:opacity-100 transition-opacity text-amber-400 hover:text-amber-600"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <div className="py-6 text-center border border-dashed border-black/5 rounded-2xl opacity-30 italic text-xs">
                        No feedback generated yet.
                      </div>
                    )}
                  </section>

                  <section>
                    <div className="flex justify-between items-center mb-4 border-b border-black/5 pb-2">
                      <h3 className="text-xs font-bold uppercase tracking-widest opacity-40">Custom Fields</h3>
                      {isAdmin && !isStudentViewOnly && (
                        <button 
                          onClick={() => setIsAddingCustomField(true)}
                          className="text-[10px] font-bold text-[#5A5A40] hover:underline"
                        >
                          + ADD FIELD
                        </button>
                      )}
                    </div>
                    
                    {isAddingCustomField && (
                      <div className="mb-4 flex gap-2">
                        <input 
                          autoFocus
                          type="text"
                          placeholder="Field Name (e.g. Blood Group)"
                          value={newFieldName}
                          onChange={(e) => setNewFieldName(e.target.value)}
                          className="flex-1 bg-[#F5F5F0] border border-black/5 p-2 rounded-lg text-xs"
                        />
                        <button 
                          onClick={() => {
                            if (!newFieldName.trim()) return;
                            const updated = classes.map(c => {
                              if (c.id === selectedClassId) {
                                return {
                                  ...c,
                                  students: c.students.map(s => s.id === viewingStudent.id ? { 
                                    ...s, 
                                    customFields: { ...(s.customFields || {}), [newFieldName]: '' } 
                                  } : s)
                                };
                              }
                              return c;
                            });
                            updateClasses(updated);
                            setNewFieldName('');
                            setIsAddingCustomField(false);
                          }}
                          className="px-3 py-1 bg-[#5A5A40] text-white rounded-lg text-xs"
                        >
                          Add
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {Object.entries(viewingStudent.customFields || {}).map(([key, value]) => (
                        <div key={key}>
                          <label className="text-[10px] font-bold uppercase tracking-widest opacity-40 block mb-1">{key}</label>
                          <input 
                            disabled={!isAdmin || isStudentViewOnly}
                            type="text"
                            value={value}
                            onChange={(e) => {
                              const updated = classes.map(c => {
                                if (c.id === selectedClassId) {
                                  return {
                                    ...c,
                                    students: c.students.map(s => s.id === viewingStudent.id ? { 
                                      ...s, 
                                      customFields: { ...(s.customFields || {}), [key]: e.target.value } 
                                    } : s)
                                  };
                                }
                                return c;
                              });
                              updateClasses(updated);
                            }}
                            className="w-full bg-[#F5F5F0] border border-black/5 p-3 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20 disabled:opacity-60"
                          />
                        </div>
                      ))}
                    </div>
                  </section>

                  <section>
                    <h3 className="text-xs font-bold uppercase tracking-widest opacity-40 mb-4 border-b border-black/5 pb-2">Academic Performance</h3>
                    <div className="bg-[#F5F5F0] rounded-2xl p-6">
                      <div className="flex justify-between items-center mb-4">
                        <span className="text-sm font-medium">Overall Attendance</span>
                        <span className="text-sm font-bold text-[#5A5A40]">
                          {(() => {
                            const studentAttendance = selectedClass.attendance.filter(a => a.studentId === viewingStudent.id);
                            const total = Array.from(new Set(selectedClass.attendance.map(a => a.date))).length;
                            const present = studentAttendance.filter(a => a.status === 'present').length;
                            return total > 0 ? Math.round((present / total) * 100) : 0;
                          })()}%
                        </span>
                      </div>
                      <div className="w-full bg-white rounded-full h-2 overflow-hidden">
                        <div 
                          className="bg-[#5A5A40] h-full transition-all duration-1000"
                          style={{ width: `${(() => {
                            const studentAttendance = selectedClass.attendance.filter(a => a.studentId === viewingStudent.id);
                            const total = Array.from(new Set(selectedClass.attendance.map(a => a.date))).length;
                            const present = studentAttendance.filter(a => a.status === 'present').length;
                            return total > 0 ? Math.round((present / total) * 100) : 0;
                          })()}%` }}
                        />
                      </div>
                    </div>
                  </section>
                </div>

                {/* Right: QR & Quick Actions */}
                <div className="space-y-8">
                  <section className="bg-[#F5F5F0] p-6 rounded-3xl border border-black/5 text-center">
                    <h3 className="text-[10px] font-bold uppercase tracking-widest opacity-40 mb-4">Student Access Key</h3>
                    <div className="bg-white p-4 rounded-2xl inline-block mb-4 shadow-sm">
                      <QRCodeSVG 
                        value={`${window.location.origin}/${bridgeId}?studentId=${viewingStudent.id}&viewOnly=true`} 
                        size={160} 
                      />
                    </div>
                    <p className="text-[10px] opacity-40 leading-relaxed">
                      Students can scan this code to view their individual profile, attendance, and marks securely.
                    </p>
                  </section>

                  {isAdmin && !isStudentViewOnly && (
                    <section className="space-y-3">
                      <button 
                        onClick={() => window.print()}
                        className="w-full py-3 bg-[#1A1A1A] text-white rounded-xl text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2"
                      >
                        <Download size={14} /> DOWNLOAD REPORT
                      </button>
                      <button 
                        onClick={() => deleteStudent(viewingStudent.id)}
                        className="w-full py-3 border border-red-200 text-red-500 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-red-50 transition-colors"
                      >
                        REMOVE STUDENT
                      </button>
                    </section>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {isShareModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white w-full max-w-md rounded-[2rem] p-4 shadow-2xl relative"
            >
              <button 
                onClick={() => setIsShareModalOpen(false)}
                className="absolute top-6 right-6 p-2 hover:bg-[#1A1A1A]/5 rounded-full transition-colors z-10"
              >
                <X size={20} className="opacity-40" />
              </button>

              <div style={{ textAlign: 'center', padding: '30px', backgroundColor: '#F5F5F0', borderRadius: '16px', border: '1px solid rgba(26, 26, 26, 0.1)', fontFamily: 'sans-serif' }}>
                <h2 style={{ fontFamily: "'Georgia', serif", fontStyle: 'italic', color: '#1A1A1A', marginBottom: '10px', fontSize: '24px' }}>ShareIdeas</h2>
                <p style={{ color: 'rgba(26, 26, 26, 0.6)', fontSize: '14px', marginBottom: '25px', maxWidth: '300px', marginLeft: 'auto', marginRight: 'auto' }}>
                  Access our professional academic hub to sync notes and research instantly.
                </p>
                <a 
                  href={window.location.href} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  style={{ display: 'inline-block', padding: '14px 32px', backgroundColor: '#1A1A1A', color: '#F5F5F0', textDecoration: 'none', borderRadius: '50px', fontWeight: 'bold', fontSize: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}
                >
                   🚀 ENTER STUDY SPACE
                </a>
              </div>

              <div className="mt-6 text-center">
                <button 
                  onClick={() => {
                    navigator.clipboard.writeText(window.location.href);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="text-[10px] font-bold uppercase tracking-widest opacity-40 hover:opacity-100 transition-opacity flex items-center justify-center gap-2 mx-auto"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? 'Copied Link!' : 'Copy Hub Link'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}

        {isBulkPasteOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white w-full max-w-2xl rounded-[2rem] p-8 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-2xl font-serif italic text-[#1A1A1A]">Bulk Paste from Excel</h2>
                  <p className="text-sm opacity-50 mt-1">Paste your data below. Format: RollNo [TAB] Value</p>
                </div>
                <button onClick={() => setIsBulkPasteOpen(false)} className="p-2 hover:bg-gray-100 rounded-full">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl text-xs text-amber-800">
                  <p className="font-bold mb-1">Instructions:</p>
                  <ul className="list-disc list-inside space-y-1">
                    <li>Copy a column from Excel (Roll Numbers and Values).</li>
                    <li>Paste it into the box below.</li>
                    <li>If you only paste values, they will be mapped to students in the current table order.</li>
                    <li>For attendance: use "P" or "1" for Present, anything else for Absent.</li>
                  </ul>
                </div>

                <textarea
                  value={bulkPasteInput}
                  onChange={(e) => setBulkPasteInput(e.target.value)}
                  placeholder="RollNo1	Value1&#10;RollNo2	Value2..."
                  className="w-full h-64 bg-[#F5F5F0] border border-black/5 p-4 rounded-xl font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#5A5A40]/20"
                />

                <div className="flex gap-3">
                  <button
                    onClick={handleBulkPaste}
                    className="flex-1 py-4 bg-[#5A5A40] text-white rounded-xl font-bold uppercase tracking-widest hover:bg-[#4A4A30] transition-colors"
                  >
                    Process & Paste
                  </button>
                  <button
                    onClick={() => setIsBulkPasteOpen(false)}
                    className="px-8 py-4 bg-gray-100 text-gray-600 rounded-xl font-bold uppercase tracking-widest hover:bg-gray-200 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {isLoginModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white w-full max-w-sm rounded-[2rem] p-8 shadow-2xl"
            >
              <div className="text-center mb-8">
                <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Zap size={32} />
                </div>
                <h2 className="text-2xl font-serif italic text-[#1A1A1A]">Admin Access</h2>
                <p className="text-sm opacity-50 mt-2">Enter your password to enable editing features.</p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-widest opacity-40 block mb-1">Password</label>
                  <input 
                    autoFocus
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAdminLogin()}
                    className="w-full bg-[#F5F5F0] border border-black/5 p-4 rounded-xl text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                    placeholder="••••••••"
                  />
                  {loginError && <p className="text-rose-500 text-[10px] font-bold mt-2 text-center uppercase tracking-wider">{loginError}</p>}
                </div>

                <button
                  onClick={handleAdminLogin}
                  className="w-full py-4 bg-[#1A1A1A] text-white rounded-xl font-bold uppercase tracking-widest hover:bg-black transition-colors"
                >
                  Login as Admin
                </button>
                <button
                  onClick={() => setIsLoginModalOpen(false)}
                  className="w-full py-2 text-gray-400 text-[10px] font-bold uppercase tracking-widest hover:text-gray-600"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`
        @media print {
          aside, header, footer, .no-print { display: none !important; }
          main { padding: 0 !important; margin: 0 !important; }
          .max-w-6xl { max-width: 100% !important; }
          table { border-collapse: collapse !important; width: 100% !important; }
          th, td { border: 1px solid #ddd !important; padding: 8px !important; }
          .sticky { position: static !important; }
          .bg-[#1A1A1A] { background: #000 !important; color: #fff !important; }
          .bg-rose-500 { background: #f43f5e !important; color: #fff !important; -webkit-print-color-adjust: exact; }
        }
`}</style>

      <footer className="max-w-6xl mx-auto p-8 text-center">
        <p className="text-[9px] font-mono uppercase tracking-[0.2em] opacity-30">ShareIdeas • Academic Collaboration Platform • Secure Sync</p>
      </footer>
    </div>
  );
}
