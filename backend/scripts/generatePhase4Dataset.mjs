#!/usr/bin/env node
/**
 * Deterministic Phase 4 synthetic dataset generator for Member 1.
 * Academic transcripts and language certificates only. No real personal data.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const SEED = 20261219;
const DATASET_VERSION = '1.0.0';
const EVALUATION_REFERENCE_DATE = '2026-12-19';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');
const datasetRoot = path.join(backendRoot, 'tests/fixtures/phase-4');

const DIRS = [
  'transcripts',
  'language-certificates',
  'ground-truth',
  'invalid-documents',
  'edge-cases',
  'reference',
];

function mulberry32(seed) {
  let t = seed >>> 0;
  return function next() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(SEED);

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function escapePdfLiteral(value) {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildDigitalPdf(lines, options = {}) {
  const rotate = options.rotate ?? 0;
  const textCommands = lines
    .map((line, index) => {
      const y = 740 - index * 18;
      return `BT /F1 11 Tf 40 ${y} Td (${escapePdfLiteral(line)}) Tj ET`;
    })
    .join('\n');
  const streamBody = `${textCommands}\n`;
  const rotateEntry = rotate ? ` /Rotate ${rotate}` : '';
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792]${rotateEntry} /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'utf8')} >>\nstream\n${streamBody}endstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

const FONT_5X7 = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0e],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x01, 0x01, 0x01, 0x01, 0x11, 0x11, 0x0e],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0e, 0x11, 0x10, 0x0e, 0x01, 0x11, 0x0e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  a: [0x00, 0x00, 0x0e, 0x01, 0x0f, 0x11, 0x0f],
  b: [0x10, 0x10, 0x1e, 0x11, 0x11, 0x11, 0x1e],
  c: [0x00, 0x00, 0x0e, 0x11, 0x10, 0x11, 0x0e],
  d: [0x01, 0x01, 0x0f, 0x11, 0x11, 0x11, 0x0f],
  e: [0x00, 0x00, 0x0e, 0x11, 0x1f, 0x10, 0x0e],
  f: [0x06, 0x08, 0x1c, 0x08, 0x08, 0x08, 0x08],
  g: [0x00, 0x00, 0x0f, 0x11, 0x0f, 0x01, 0x0e],
  h: [0x10, 0x10, 0x1e, 0x11, 0x11, 0x11, 0x11],
  i: [0x04, 0x00, 0x0c, 0x04, 0x04, 0x04, 0x0e],
  j: [0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0c],
  k: [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12],
  l: [0x0c, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  m: [0x00, 0x00, 0x1a, 0x15, 0x15, 0x15, 0x15],
  n: [0x00, 0x00, 0x1e, 0x11, 0x11, 0x11, 0x11],
  o: [0x00, 0x00, 0x0e, 0x11, 0x11, 0x11, 0x0e],
  p: [0x00, 0x00, 0x1e, 0x11, 0x1e, 0x10, 0x10],
  q: [0x00, 0x00, 0x0f, 0x11, 0x0f, 0x01, 0x01],
  r: [0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10],
  s: [0x00, 0x00, 0x0f, 0x10, 0x0e, 0x01, 0x1e],
  t: [0x08, 0x08, 0x1c, 0x08, 0x08, 0x08, 0x06],
  u: [0x00, 0x00, 0x11, 0x11, 0x11, 0x13, 0x0d],
  v: [0x00, 0x00, 0x11, 0x11, 0x11, 0x0a, 0x04],
  w: [0x00, 0x00, 0x11, 0x11, 0x15, 0x15, 0x0a],
  x: [0x00, 0x00, 0x11, 0x0a, 0x04, 0x0a, 0x11],
  y: [0x00, 0x00, 0x11, 0x11, 0x0f, 0x01, 0x0e],
  z: [0x00, 0x00, 0x1f, 0x02, 0x04, 0x08, 0x1f],
  0: [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  1: [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  2: [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  3: [0x0e, 0x11, 0x01, 0x06, 0x01, 0x11, 0x0e],
  4: [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  5: [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  6: [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  7: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  8: [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  9: [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ':': [0x00, 0x04, 0x00, 0x00, 0x04, 0x00, 0x00],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04],
  '/': [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  '-': [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  ',': [0x00, 0x00, 0x00, 0x00, 0x04, 0x04, 0x08],
};

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return ~c >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, gray) {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width + 1)] = 0;
    gray.copy(raw, y * (width + 1) + 1, y * width, (y + 1) * width);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderTextImage(lines, options = {}) {
  const scale = options.scale ?? 3;
  const width = options.width ?? 900;
  const height = options.height ?? 1200;
  const gray = Buffer.alloc(width * height, 255);
  const drawPixel = (x, y, value) => {
    if (x >= 0 && y >= 0 && x < width && y < height) {
      gray[y * width + x] = value;
    }
  };

  lines.forEach((line, lineIndex) => {
    let cursorX = 24;
    const cursorY = 28 + lineIndex * (8 * scale + 8);
    for (const char of line) {
      const glyph = FONT_5X7[char] ?? FONT_5X7[' '];
      for (let row = 0; row < 7; row += 1) {
        for (let col = 0; col < 5; col += 1) {
          if (glyph[row] & (1 << (4 - col))) {
            for (let dy = 0; dy < scale; dy += 1) {
              for (let dx = 0; dx < scale; dx += 1) {
                drawPixel(cursorX + col * scale + dx, cursorY + row * scale + dy, 0);
              }
            }
          }
        }
      }
      cursorX += 6 * scale;
    }
  });

  if (options.poorQuality) {
    for (let i = 0; i < gray.length; i += 1) {
      if (rng() < 0.08) {
        gray[i] = rng() < 0.5 ? 40 : 210;
      } else if (gray[i] < 128) {
        gray[i] = 70;
      } else {
        gray[i] = 200;
      }
    }
  }

  if (options.lowContrast) {
    for (let i = 0; i < gray.length; i += 1) {
      gray[i] = gray[i] < 128 ? 140 : 190;
    }
  }

  if (options.partialMask) {
    const y0 = options.partialMask.y0;
    const y1 = options.partialMask.y1;
    for (let y = y0; y < y1 && y < height; y += 1) {
      gray.fill(0, y * width, y * width + width);
    }
  }

  let outWidth = width;
  let outHeight = height;
  let out = gray;
  const rotation = options.rotate ?? 0;
  if (rotation === 90) {
    outWidth = height;
    outHeight = width;
    out = Buffer.alloc(outWidth * outHeight, 255);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const nx = height - 1 - y;
        const ny = x;
        out[ny * outWidth + nx] = gray[y * width + x];
      }
    }
  } else if (rotation === 180) {
    out = Buffer.alloc(width * height, 255);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        out[(height - 1 - y) * width + (width - 1 - x)] = gray[y * width + x];
      }
    }
  }

  return encodePng(outWidth, outHeight, out);
}

function resetDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
  fs.mkdirSync(dirPath, { recursive: true });
}

function writeFile(relativePath, buffer) {
  const absolute = path.join(datasetRoot, relativePath);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, buffer);
  return {
    relativePath,
    bytes: buffer.length,
    sha256: sha256(buffer),
  };
}

const IDENTITIES = {
  reference: {
    fullName: 'Casey Reference',
    dateOfBirth: '1999-03-14',
    registrationNumber: 'SYN-REF-1001',
    institutionName: 'Synthetic North College',
  },
  evalPrimary: {
    fullName: 'Jordan Synthetic',
    dateOfBirth: '1998-09-20',
    registrationNumber: 'SYN-EVAL-2002',
    institutionName: 'Synthetic Harbor Institute',
  },
  evalAlt: {
    fullName: 'Riley Placeholder',
    dateOfBirth: '2000-01-08',
    registrationNumber: 'SYN-EVAL-2003',
    institutionName: 'Synthetic Harbor Institute',
  },
  evalMismatch: {
    fullName: 'Morgan Fixture',
    dateOfBirth: '1997-11-30',
    registrationNumber: 'SYN-EVAL-2004',
    institutionName: 'Synthetic Harbor Institute',
  },
};

function transcriptLines(fields) {
  const lines = ['SYNTHETIC ACADEMIC TRANSCRIPT', 'DocVerify AI Phase 4 fixture'];
  if (fields.fullName) lines.push(`Student Name: ${fields.fullName}`);
  if (fields.dateOfBirth) lines.push(`Date of Birth: ${fields.dateOfBirth}`);
  if (fields.registrationNumber) lines.push(`Registration Number: ${fields.registrationNumber}`);
  if (fields.institutionName) lines.push(`Institution: ${fields.institutionName}`);
  if (fields.program) lines.push(`Degree Title: ${fields.program}`);
  lines.push('Course  Marks  Grade');
  for (const course of fields.courses ?? []) {
    lines.push(`${course.code} ${course.title} ${course.marks} ${course.grade}`);
  }
  if (fields.gpa) lines.push(`Cumulative GPA: ${fields.gpa}`);
  if (fields.ects) lines.push(`Total ECTS: ${fields.ects}`);
  if (fields.issueDate) lines.push(`Issue Date: ${fields.issueDate}`);
  return lines;
}

function languageLines(fields) {
  const lines = ['SYNTHETIC LANGUAGE PROFICIENCY CERTIFICATE', 'DocVerify AI Phase 4 fixture'];
  if (fields.testName) lines.push(fields.testName);
  if (fields.fullName) lines.push(`Candidate Name: ${fields.fullName}`);
  if (fields.dateOfBirth) lines.push(`Date of Birth: ${fields.dateOfBirth}`);
  if (fields.certificateId) lines.push(`Certificate ID: ${fields.certificateId}`);
  if (fields.proficiencyLevel) lines.push(`Proficiency Level: ${fields.proficiencyLevel}`);
  if (fields.scoreLabel && fields.scoreValue) {
    lines.push(`${fields.scoreLabel}: ${fields.scoreValue}`);
  }
  if (fields.testDate) lines.push(`Test Date: ${fields.testDate}`);
  if (fields.institutionName) lines.push(`Institution: ${fields.institutionName}`);
  return lines;
}

function sample(partial) {
  return {
    declaredDocumentType: partial.expectedClassification,
    expectedExtraction: {
      status: 'COMPLETED',
      method: 'PDF_EMBEDDED_TEXT',
      fields: partial.visibleFields,
    },
    expectedValidation: {
      uploadAccepted: true,
      contentValid: true,
      issues: [],
    },
    expectedVerification: {},
    notes: [],
    ...partial,
  };
}

function buildCatalog() {
  const ref = IDENTITIES.reference;
  const primary = IDENTITIES.evalPrimary;
  const alt = IDENTITIES.evalAlt;
  const mismatch = IDENTITIES.evalMismatch;

  const validCourses = [
    { code: 'CS101', title: 'Algorithms', marks: '78', grade: 'B' },
    { code: 'CS202', title: 'Databases', marks: '85', grade: 'A' },
    { code: 'MA110', title: 'DiscreteMath', marks: '73', grade: 'B' },
  ];

  const samples = [];

  const addPdf = (meta, lines, pdfOptions = {}) => {
    samples.push({
      ...meta,
      mimeType: 'application/pdf',
      sourceLines: lines,
      build: () => buildDigitalPdf(lines, pdfOptions),
    });
  };

  const addPng = (meta, lines, imageOptions = {}) => {
    samples.push({
      ...meta,
      mimeType: 'image/png',
      sourceLines: lines,
      expectedExtraction: {
        ...(meta.expectedExtraction ?? {}),
        method: meta.expectedExtraction?.method ?? 'OCR_IMAGE',
      },
      build: () => renderTextImage(lines, imageOptions),
    });
  };

  addPdf(
    sample({
      id: 'TRN-REF-VALID-01',
      split: 'reference',
      category: 'transcript',
      scenario: 'valid-transcript',
      relativePath: 'reference/TRN-REF-VALID-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: ref.fullName,
        dateOfBirth: ref.dateOfBirth,
        registrationNumber: ref.registrationNumber,
        institutionName: ref.institutionName,
        gpa: { value: 3.6, scale: 4.0 },
        issueDate: '2025-06-15',
      },
      expectedVerification: { academicRequirements: 'PASSED' },
    }),
    transcriptLines({
      ...ref,
      program: 'Bachelor of Science in Computer Science',
      courses: validCourses,
      gpa: '3.60 / 4.0',
      ects: '180',
      issueDate: '2025-06-15',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-REF-VALID-02',
      split: 'reference',
      category: 'transcript',
      scenario: 'valid-transcript',
      relativePath: 'reference/TRN-REF-VALID-02.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: ref.fullName,
        dateOfBirth: ref.dateOfBirth,
        registrationNumber: ref.registrationNumber,
        institutionName: ref.institutionName,
        gpa: { value: 3.1, scale: 4.0 },
        issueDate: '2025-06-15',
      },
      expectedVerification: { academicRequirements: 'PASSED' },
    }),
    transcriptLines({
      ...ref,
      program: 'Bachelor of Science in Computer Science',
      courses: validCourses,
      gpa: '3.10 / 4.0',
      ects: '168',
      issueDate: '2025-06-15',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-REF-IELTS-VALID-01',
      split: 'reference',
      category: 'language-certificate',
      scenario: 'valid-language-certificate',
      relativePath: 'reference/LNG-REF-IELTS-VALID-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: ref.fullName,
        dateOfBirth: ref.dateOfBirth,
        certificateId: 'SYN-IELTS-REF-1001',
        languageTestName: 'IELTS',
        languageScore: 7.0,
        proficiencyLevel: 'C1',
        issueDate: '2026-03-01',
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        languageCertificateValidity: 'PASSED',
      },
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...ref,
      certificateId: 'SYN-IELTS-REF-1001',
      proficiencyLevel: 'C1',
      scoreLabel: 'Overall Band Score',
      scoreValue: '7.0',
      testDate: '2026-03-01',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-REF-TOEFL-VALID-01',
      split: 'reference',
      category: 'language-certificate',
      scenario: 'valid-language-certificate',
      relativePath: 'reference/LNG-REF-TOEFL-VALID-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: ref.fullName,
        dateOfBirth: ref.dateOfBirth,
        certificateId: 'SYN-TOEFL-REF-1001',
        languageTestName: 'TOEFL',
        languageScore: 98,
        proficiencyLevel: 'C1',
        issueDate: '2026-02-10',
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        languageCertificateValidity: 'PASSED',
      },
    }),
    languageLines({
      testName: 'TOEFL iBT',
      ...ref,
      certificateId: 'SYN-TOEFL-REF-1001',
      proficiencyLevel: 'C1',
      scoreLabel: 'Total Score',
      scoreValue: '98',
      testDate: '2026-02-10',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-VALID-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'valid-transcript',
      relativePath: 'transcripts/TRN-EVAL-VALID-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: primary.dateOfBirth,
        registrationNumber: primary.registrationNumber,
        institutionName: primary.institutionName,
        gpa: { value: 3.55, scale: 4.0 },
        ects: 180,
        issueDate: '2025-07-01',
      },
      expectedVerification: { academicRequirements: 'PASSED' },
    }),
    transcriptLines({
      ...primary,
      program: 'Bachelor of Science in Software Engineering',
      courses: validCourses,
      gpa: '3.55 / 4.0',
      ects: '180',
      issueDate: '2025-07-01',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-VALID-02',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'valid-transcript',
      relativePath: 'transcripts/TRN-EVAL-VALID-02.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: alt.fullName,
        dateOfBirth: alt.dateOfBirth,
        registrationNumber: alt.registrationNumber,
        institutionName: alt.institutionName,
        gpa: { value: 3.2, scale: 4.0 },
        ects: 168,
        issueDate: '2025-05-20',
      },
      expectedVerification: { academicRequirements: 'PASSED' },
    }),
    transcriptLines({
      ...alt,
      program: 'Bachelor of Science in Information Technology',
      courses: validCourses,
      gpa: '3.20 / 4.0',
      ects: '168',
      issueDate: '2025-05-20',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-NONAME-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'missing-student-name',
      relativePath: 'transcripts/TRN-EVAL-NONAME-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: null,
        dateOfBirth: primary.dateOfBirth,
        registrationNumber: primary.registrationNumber,
        institutionName: primary.institutionName,
        gpa: { value: 3.4, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['missing-student-name'],
      },
      expectedVerification: {
        academicRequirements: 'PASSED',
        applicantIdentityConsistency: 'NEEDS_REVIEW',
      },
    }),
    transcriptLines({
      dateOfBirth: primary.dateOfBirth,
      registrationNumber: primary.registrationNumber,
      institutionName: primary.institutionName,
      courses: validCourses,
      gpa: '3.40 / 4.0',
      issueDate: '2025-07-01',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-BADREG-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'incorrect-registration-number',
      relativePath: 'transcripts/TRN-EVAL-BADREG-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: primary.dateOfBirth,
        registrationNumber: 'INVALID-REG',
        institutionName: primary.institutionName,
        gpa: { value: 3.5, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['incorrect-registration-number'],
      },
      expectedVerification: { academicRequirements: 'PASSED' },
      notes: [
        'Current parseDocumentFields does not extract registration numbers. Ground truth still records the visible incorrect identifier.',
      ],
    }),
    transcriptLines({
      ...primary,
      registrationNumber: 'INVALID-REG',
      courses: validCourses,
      gpa: '3.50 / 4.0',
      issueDate: '2025-07-01',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-NOINST-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'missing-institution-details',
      relativePath: 'transcripts/TRN-EVAL-NOINST-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: primary.dateOfBirth,
        registrationNumber: primary.registrationNumber,
        institutionName: null,
        gpa: { value: 3.45, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['missing-institution-details'],
      },
      expectedVerification: { academicRequirements: 'PASSED' },
    }),
    transcriptLines({
      fullName: primary.fullName,
      dateOfBirth: primary.dateOfBirth,
      registrationNumber: primary.registrationNumber,
      courses: validCourses,
      gpa: '3.45 / 4.0',
      issueDate: '2025-07-01',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-BADDATE-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'invalid-dates',
      relativePath: 'transcripts/TRN-EVAL-BADDATE-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: '32/13/1998',
        registrationNumber: primary.registrationNumber,
        institutionName: primary.institutionName,
        gpa: { value: 3.3, scale: 4.0 },
        issueDate: '2025-99-40',
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['invalid-dates'],
      },
      expectedVerification: { academicRequirements: 'PASSED' },
      notes: [
        'Visible dates are calendrically invalid. Current normalizeDateString does not reject impossible day/month values.',
      ],
    }),
    transcriptLines({
      ...primary,
      dateOfBirth: '32/13/1998',
      courses: validCourses,
      gpa: '3.30 / 4.0',
      issueDate: '2025-99-40',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-NOGRADES-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'missing-grades',
      relativePath: 'transcripts/TRN-EVAL-NOGRADES-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: primary.dateOfBirth,
        registrationNumber: primary.registrationNumber,
        institutionName: primary.institutionName,
        gpa: null,
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['missing-grades'],
      },
      expectedVerification: { academicRequirements: 'NEEDS_REVIEW' },
    }),
    transcriptLines({
      ...primary,
      courses: [
        { code: 'CS101', title: 'Algorithms', marks: '', grade: '' },
        { code: 'CS202', title: 'Databases', marks: '', grade: '' },
      ],
      issueDate: '2025-07-01',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-INCONSISTENT-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'inconsistent-marks-and-grades',
      relativePath: 'transcripts/TRN-EVAL-INCONSISTENT-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: primary.dateOfBirth,
        registrationNumber: primary.registrationNumber,
        institutionName: primary.institutionName,
        gpa: { value: 3.7, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['inconsistent-marks-and-grades'],
      },
      expectedVerification: { academicRequirements: 'PASSED' },
      notes: [
        'Course CS101 shows marks 92 with grade F. Current verification checks GPA text and does not audit per-course mark/grade consistency.',
      ],
    }),
    transcriptLines({
      ...primary,
      courses: [
        { code: 'CS101', title: 'Algorithms', marks: '92', grade: 'F' },
        { code: 'CS202', title: 'Databases', marks: '41', grade: 'A' },
      ],
      gpa: '3.70 / 4.0',
      issueDate: '2025-07-01',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-INCOMPLETE-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'invalid-or-incomplete-transcript',
      relativePath: 'transcripts/TRN-EVAL-INCOMPLETE-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: null,
        registrationNumber: null,
        institutionName: null,
        gpa: null,
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['incomplete-transcript', 'missing-grades', 'missing-institution-details'],
      },
      expectedVerification: { academicRequirements: 'NEEDS_REVIEW' },
    }),
    [
      'SYNTHETIC ACADEMIC TRANSCRIPT',
      `Student Name: ${primary.fullName}`,
      'This page is incomplete and lists no courses or GPA.',
    ],
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-GPA-BAND-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'gpa-manual-review-band',
      relativePath: 'transcripts/TRN-EVAL-GPA-BAND-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: primary.dateOfBirth,
        institutionName: primary.institutionName,
        gpa: { value: 2.85, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: true,
        issues: ['gpa-in-manual-review-band'],
      },
      expectedVerification: { academicRequirements: 'NEEDS_REVIEW' },
    }),
    transcriptLines({
      ...primary,
      courses: validCourses,
      gpa: '2.85 / 4.0',
      issueDate: '2025-07-01',
    }),
  );

  addPdf(
    sample({
      id: 'TRN-EVAL-GPA-LOW-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'gpa-below-minimum',
      relativePath: 'transcripts/TRN-EVAL-GPA-LOW-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: primary.dateOfBirth,
        institutionName: primary.institutionName,
        gpa: { value: 2.4, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['gpa-below-minimum'],
      },
      expectedVerification: { academicRequirements: 'FAILED' },
    }),
    transcriptLines({
      ...primary,
      courses: validCourses,
      gpa: '2.40 / 4.0',
      issueDate: '2025-07-01',
    }),
  );

  const duplicateLines = transcriptLines({
    ...primary,
    courses: validCourses,
    gpa: '3.55 / 4.0',
    issueDate: '2025-07-01',
  });
  addPdf(
    sample({
      id: 'TRN-EVAL-DUP-A',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'duplicate-document',
      relativePath: 'edge-cases/TRN-EVAL-DUP-A.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        gpa: { value: 3.55, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: true,
        issues: ['duplicate-of:TRN-EVAL-DUP-B'],
      },
      expectedVerification: { academicRequirements: 'PASSED' },
    }),
    duplicateLines,
  );
  addPdf(
    sample({
      id: 'TRN-EVAL-DUP-B',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'duplicate-document',
      relativePath: 'edge-cases/TRN-EVAL-DUP-B.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        gpa: { value: 3.55, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: true,
        issues: ['duplicate-of:TRN-EVAL-DUP-A'],
      },
      expectedVerification: { academicRequirements: 'PASSED' },
    }),
    duplicateLines,
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-IELTS-VALID-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'valid-language-certificate',
      relativePath: 'language-certificates/LNG-EVAL-IELTS-VALID-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        dateOfBirth: primary.dateOfBirth,
        certificateId: 'SYN-IELTS-EVAL-2002',
        languageTestName: 'IELTS',
        languageScore: 7.5,
        proficiencyLevel: 'C1',
        issueDate: '2026-04-01',
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        languageCertificateValidity: 'PASSED',
      },
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...primary,
      certificateId: 'SYN-IELTS-EVAL-2002',
      proficiencyLevel: 'C1',
      scoreLabel: 'Overall Band Score',
      scoreValue: '7.5',
      testDate: '2026-04-01',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-TOEFL-VALID-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'valid-language-certificate',
      relativePath: 'language-certificates/LNG-EVAL-TOEFL-VALID-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: alt.fullName,
        dateOfBirth: alt.dateOfBirth,
        certificateId: 'SYN-TOEFL-EVAL-2003',
        languageTestName: 'TOEFL',
        languageScore: 100,
        proficiencyLevel: 'C1',
        issueDate: '2026-03-12',
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        languageCertificateValidity: 'PASSED',
      },
    }),
    languageLines({
      testName: 'TOEFL iBT',
      ...alt,
      certificateId: 'SYN-TOEFL-EVAL-2003',
      proficiencyLevel: 'C1',
      scoreLabel: 'Total Score',
      scoreValue: '100',
      testDate: '2026-03-12',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-CAM-VALID-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'valid-language-certificate',
      relativePath: 'language-certificates/LNG-EVAL-CAM-VALID-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        certificateId: 'SYN-CAM-EVAL-2002',
        languageTestName: 'CAMBRIDGE_C1',
        languageScore: 180,
        proficiencyLevel: 'C1',
        issueDate: '2026-02-18',
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        languageCertificateValidity: 'PASSED',
      },
    }),
    languageLines({
      testName: 'Cambridge C1 Advanced',
      fullName: primary.fullName,
      dateOfBirth: primary.dateOfBirth,
      certificateId: 'SYN-CAM-EVAL-2002',
      proficiencyLevel: 'C1',
      scoreLabel: 'Overall Score',
      scoreValue: '180',
      testDate: '2026-02-18',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-EXPIRED-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'expired-language-certificate',
      relativePath: 'language-certificates/LNG-EVAL-EXPIRED-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        certificateId: 'SYN-IELTS-EVAL-EXP-2002',
        languageTestName: 'IELTS',
        languageScore: 7.0,
        proficiencyLevel: 'C1',
        issueDate: '2023-01-15',
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['expired-language-certificate'],
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        languageCertificateValidity: 'FAILED',
      },
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...primary,
      certificateId: 'SYN-IELTS-EVAL-EXP-2002',
      proficiencyLevel: 'C1',
      scoreLabel: 'Overall Band Score',
      scoreValue: '7.0',
      testDate: '2023-01-15',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-NOSCORE-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'missing-test-scores',
      relativePath: 'language-certificates/LNG-EVAL-NOSCORE-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        certificateId: 'SYN-IELTS-EVAL-NOSCORE',
        languageTestName: 'IELTS',
        languageScore: null,
        proficiencyLevel: 'C1',
        issueDate: '2026-04-01',
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['missing-test-scores'],
      },
      expectedVerification: { languageScoreRequirement: 'NEEDS_REVIEW' },
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...primary,
      certificateId: 'SYN-IELTS-EVAL-NOSCORE',
      proficiencyLevel: 'C1',
      testDate: '2026-04-01',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-NOLEVEL-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'missing-proficiency-levels',
      relativePath: 'language-certificates/LNG-EVAL-NOLEVEL-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        certificateId: 'SYN-IELTS-EVAL-NOLEVEL',
        languageTestName: 'IELTS',
        languageScore: 7.0,
        proficiencyLevel: null,
        issueDate: '2026-04-01',
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['missing-proficiency-levels'],
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        languageCertificateValidity: 'PASSED',
      },
      notes: [
        'Current verification uses numeric scores and does not require a CEFR proficiency-level field.',
      ],
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...primary,
      certificateId: 'SYN-IELTS-EVAL-NOLEVEL',
      scoreLabel: 'Overall Band Score',
      scoreValue: '7.0',
      testDate: '2026-04-01',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-BADID-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'invalid-certificate-identifiers',
      relativePath: 'language-certificates/LNG-EVAL-BADID-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        certificateId: '12',
        languageTestName: 'IELTS',
        languageScore: 7.0,
        proficiencyLevel: 'B2',
        issueDate: '2026-04-01',
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['invalid-certificate-identifiers'],
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        languageCertificateValidity: 'PASSED',
      },
      notes: [
        'Current field parser does not extract or validate certificate identifiers.',
      ],
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...primary,
      certificateId: '12',
      proficiencyLevel: 'B2',
      scoreLabel: 'Overall Band Score',
      scoreValue: '7.0',
      testDate: '2026-04-01',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-IDMISMATCH-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'inconsistent-candidate-information',
      relativePath: 'language-certificates/LNG-EVAL-IDMISMATCH-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: mismatch.fullName,
        dateOfBirth: mismatch.dateOfBirth,
        certificateId: 'SYN-IELTS-EVAL-MISMATCH',
        languageTestName: 'IELTS',
        languageScore: 7.0,
        proficiencyLevel: 'C1',
        issueDate: '2026-04-01',
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['inconsistent-candidate-information'],
      },
      expectedVerification: {
        languageScoreRequirement: 'PASSED',
        applicantIdentityConsistency: 'NEEDS_REVIEW',
      },
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...mismatch,
      certificateId: 'SYN-IELTS-EVAL-MISMATCH',
      proficiencyLevel: 'C1',
      scoreLabel: 'Overall Band Score',
      scoreValue: '7.0',
      testDate: '2026-04-01',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-LOWSCORE-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'language-score-below-minimum',
      relativePath: 'language-certificates/LNG-EVAL-LOWSCORE-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        languageTestName: 'IELTS',
        languageScore: 6.0,
        proficiencyLevel: 'B2',
        issueDate: '2026-04-01',
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['language-score-below-minimum'],
      },
      expectedVerification: { languageScoreRequirement: 'FAILED' },
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...primary,
      certificateId: 'SYN-IELTS-EVAL-LOW',
      proficiencyLevel: 'B2',
      scoreLabel: 'Overall Band Score',
      scoreValue: '6.0',
      testDate: '2026-04-01',
    }),
  );

  addPdf(
    sample({
      id: 'LNG-EVAL-NODATE-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'missing-issue-date',
      relativePath: 'language-certificates/LNG-EVAL-NODATE-01.pdf',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        languageTestName: 'IELTS',
        languageScore: 7.0,
        issueDate: null,
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['missing-issue-date'],
      },
      expectedVerification: { languageCertificateValidity: 'NEEDS_REVIEW' },
    }),
    languageLines({
      testName: 'IELTS Academic',
      ...primary,
      certificateId: 'SYN-IELTS-EVAL-NODATE',
      proficiencyLevel: 'C1',
      scoreLabel: 'Overall Band Score',
      scoreValue: '7.0',
    }),
  );

  const scanTranscriptLines = transcriptLines({
    ...primary,
    courses: validCourses,
    gpa: '3.55 / 4.0',
    issueDate: '2025-07-01',
  });
  const scanLanguageLines = languageLines({
    testName: 'IELTS Academic',
    ...primary,
    certificateId: 'SYN-IELTS-EVAL-SCAN',
    proficiencyLevel: 'C1',
    scoreLabel: 'Overall Band Score',
    scoreValue: '7.5',
    testDate: '2026-04-01',
  });

  addPng(
    sample({
      id: 'TRN-EDGE-POOR-01',
      split: 'evaluation',
      category: 'edge-case',
      scenario: 'poor-quality-scanned-document',
      relativePath: 'edge-cases/TRN-EDGE-POOR-01.png',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        gpa: { value: 3.55, scale: 4.0 },
      },
      expectedExtraction: {
        status: 'LOW_CONFIDENCE_OR_FAILED',
        method: 'OCR_IMAGE',
        fields: {
          applicantName: primary.fullName,
          gpa: { value: 3.55, scale: 4.0 },
        },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: true,
        issues: ['poor-quality-scan'],
      },
      expectedVerification: { requiredDocumentCompleteness: 'NEEDS_REVIEW' },
      notes: ['OCR outcome depends on local Tesseract availability and image quality.'],
    }),
    scanTranscriptLines,
    { poorQuality: true },
  );

  addPng(
    sample({
      id: 'TRN-EDGE-ROT90-01',
      split: 'evaluation',
      category: 'edge-case',
      scenario: 'rotated-document',
      relativePath: 'edge-cases/TRN-EDGE-ROT90-01.png',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        gpa: { value: 3.55, scale: 4.0 },
      },
      expectedExtraction: {
        status: 'COMPLETED_OR_LOW_CONFIDENCE',
        method: 'OCR_IMAGE',
        fields: { applicantName: primary.fullName },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: true,
        issues: ['rotated-90-degrees'],
      },
    }),
    scanTranscriptLines,
    { rotate: 90 },
  );

  addPng(
    sample({
      id: 'LNG-EDGE-ROT180-01',
      split: 'evaluation',
      category: 'edge-case',
      scenario: 'rotated-document',
      relativePath: 'edge-cases/LNG-EDGE-ROT180-01.png',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        languageScore: 7.5,
      },
      expectedExtraction: {
        status: 'COMPLETED_OR_LOW_CONFIDENCE',
        method: 'OCR_IMAGE',
        fields: { languageScore: 7.5 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: true,
        issues: ['rotated-180-degrees'],
      },
    }),
    scanLanguageLines,
    { rotate: 180 },
  );

  addPng(
    sample({
      id: 'TRN-EDGE-PARTIAL-01',
      split: 'evaluation',
      category: 'edge-case',
      scenario: 'partially-unreadable-document',
      relativePath: 'edge-cases/TRN-EDGE-PARTIAL-01.png',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        gpa: null,
      },
      expectedExtraction: {
        status: 'COMPLETED_OR_LOW_CONFIDENCE',
        method: 'OCR_IMAGE',
        fields: { applicantName: primary.fullName, gpa: null },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['partially-unreadable', 'missing-grades'],
      },
      expectedVerification: { academicRequirements: 'NEEDS_REVIEW' },
    }),
    scanTranscriptLines,
    { partialMask: { y0: 430, y1: 620 } },
  );

  addPng(
    sample({
      id: 'LNG-EDGE-LOWCONTRAST-01',
      split: 'evaluation',
      category: 'edge-case',
      scenario: 'poor-quality-scanned-document',
      relativePath: 'edge-cases/LNG-EDGE-LOWCONTRAST-01.png',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      visibleFields: {
        applicantName: primary.fullName,
        languageScore: 7.5,
      },
      expectedExtraction: {
        status: 'LOW_CONFIDENCE_OR_FAILED',
        method: 'OCR_IMAGE',
        fields: { languageScore: 7.5 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: true,
        issues: ['low-contrast-scan'],
      },
    }),
    scanLanguageLines,
    { lowContrast: true },
  );

  addPdf(
    sample({
      id: 'TRN-EDGE-SCANPDF-01',
      split: 'evaluation',
      category: 'edge-case',
      scenario: 'poor-quality-scanned-document',
      relativePath: 'edge-cases/TRN-EDGE-SCANPDF-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: null,
        gpa: null,
      },
      expectedExtraction: {
        status: 'FAILED',
        method: 'OCR_SCANNED_PDF',
        fields: { applicantName: null, gpa: null },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['scanned-pdf-without-embedded-text'],
      },
      expectedVerification: { requiredDocumentCompleteness: 'NEEDS_REVIEW' },
      notes: [
        'Digital PDF contains no embedded text. Current scanned-PDF OCR fails until pages are rasterised.',
      ],
    }),
    [],
  );

  addPdf(
    sample({
      id: 'TRN-EDGE-ROTATED-PDF-01',
      split: 'evaluation',
      category: 'edge-case',
      scenario: 'rotated-document',
      relativePath: 'edge-cases/TRN-EDGE-ROTATED-PDF-01.pdf',
      expectedClassification: 'TRANSCRIPT',
      visibleFields: {
        applicantName: primary.fullName,
        gpa: { value: 3.55, scale: 4.0 },
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: true,
        issues: ['pdf-page-rotate-90'],
      },
    }),
    scanTranscriptLines,
    { rotate: 90 },
  );

  samples.push({
    ...sample({
      id: 'INV-CORRUPT-PDF-01',
      split: 'evaluation',
      category: 'invalid-document',
      scenario: 'corrupt-pdf',
      relativePath: 'invalid-documents/INV-CORRUPT-PDF-01.pdf',
      expectedClassification: 'UNKNOWN',
      declaredDocumentType: 'TRANSCRIPT',
      visibleFields: {},
      expectedExtraction: {
        status: 'FAILED',
        method: 'PDF_EMBEDDED_TEXT',
        fields: {},
      },
      expectedValidation: {
        uploadAccepted: true,
        contentValid: false,
        issues: ['corrupt-pdf'],
      },
    }),
    mimeType: 'application/pdf',
    sourceLines: [],
    build: () => Buffer.from('%PDF-1.4\n%%%CORRUPTED-BINARY-GARBAGE%%%\n', 'utf8'),
  });

  samples.push({
    ...sample({
      id: 'INV-EMPTY-01',
      split: 'evaluation',
      category: 'invalid-document',
      scenario: 'empty-file',
      relativePath: 'invalid-documents/INV-EMPTY-01.pdf',
      expectedClassification: 'UNKNOWN',
      declaredDocumentType: 'TRANSCRIPT',
      visibleFields: {},
      expectedExtraction: { status: 'FAILED', method: null, fields: {} },
      expectedValidation: {
        uploadAccepted: false,
        contentValid: false,
        issues: ['empty-file'],
      },
    }),
    mimeType: 'application/pdf',
    sourceLines: [],
    build: () => Buffer.alloc(0),
  });

  samples.push({
    ...sample({
      id: 'INV-FAKE-PDF-01',
      split: 'evaluation',
      category: 'invalid-document',
      scenario: 'signature-mismatch',
      relativePath: 'invalid-documents/INV-FAKE-PDF-01.pdf',
      expectedClassification: 'UNKNOWN',
      declaredDocumentType: 'LANGUAGE_CERTIFICATE',
      visibleFields: {},
      expectedExtraction: { status: 'FAILED', method: null, fields: {} },
      expectedValidation: {
        uploadAccepted: false,
        contentValid: false,
        issues: ['content-is-not-pdf'],
      },
    }),
    mimeType: 'application/pdf',
    sourceLines: [],
    build: () => Buffer.from('not-a-real-document', 'utf8'),
  });

  samples.push({
    ...sample({
      id: 'INV-MIME-MISMATCH-01',
      split: 'evaluation',
      category: 'invalid-document',
      scenario: 'mime-mismatch',
      relativePath: 'invalid-documents/INV-MIME-MISMATCH-01.pdf',
      expectedClassification: 'UNKNOWN',
      declaredDocumentType: 'TRANSCRIPT',
      visibleFields: {},
      expectedExtraction: { status: 'FAILED', method: null, fields: {} },
      expectedValidation: {
        uploadAccepted: false,
        contentValid: false,
        issues: ['jpeg-bytes-declared-as-pdf'],
      },
    }),
    mimeType: 'application/pdf',
    sourceLines: [],
    build: () =>
      Buffer.from([
        0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
        0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
      ]),
  });

  return samples;
}

function main() {
  fs.mkdirSync(datasetRoot, { recursive: true });
  for (const dir of DIRS) {
    resetDir(path.join(datasetRoot, dir));
  }

  const catalog = buildCatalog();
  const written = [];

  for (const item of catalog) {
    const buffer = item.build();
    const fileMeta = writeFile(item.relativePath, buffer);
    written.push({
      id: item.id,
      split: item.split,
      category: item.category,
      scenario: item.scenario,
      relativePath: item.relativePath,
      mimeType: item.mimeType,
      bytes: fileMeta.bytes,
      sha256: fileMeta.sha256,
      declaredDocumentType: item.declaredDocumentType,
      expectedClassification: item.expectedClassification,
      sourceLines: item.sourceLines,
      visibleFields: item.visibleFields,
      expectedExtraction: item.expectedExtraction,
      expectedValidation: item.expectedValidation,
      expectedVerification: item.expectedVerification,
      notes: item.notes ?? [],
    });
  }

  const labels = {
    datasetVersion: DATASET_VERSION,
    seed: SEED,
    synthetic: true,
    evaluationReferenceDate: EVALUATION_REFERENCE_DATE,
    policyFile: 'backend/data/synthetic-admissions-rules.v1.md',
    generator: 'backend/scripts/generatePhase4Dataset.mjs',
    splits: {
      reference: written.filter((item) => item.split === 'reference').map((item) => item.id),
      evaluation: written.filter((item) => item.split === 'evaluation').map((item) => item.id),
    },
    samples: written,
  };

  fs.writeFileSync(
    path.join(datasetRoot, 'ground-truth/labels.json'),
    `${JSON.stringify(labels, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(datasetRoot, 'ground-truth/splits.json'),
    `${JSON.stringify(
      {
        seed: SEED,
        leakageRule:
          'Reference identities and files must not be used as held-out evaluation evidence. Evaluation identities must not appear in the reference split.',
        referenceIdentities: [IDENTITIES.reference.fullName],
        evaluationIdentities: [
          IDENTITIES.evalPrimary.fullName,
          IDENTITIES.evalAlt.fullName,
          IDENTITIES.evalMismatch.fullName,
        ],
        reference: labels.splits.reference,
        evaluation: labels.splits.evaluation,
      },
      null,
      2,
    )}\n`,
  );

  const stats = {
    datasetVersion: DATASET_VERSION,
    seed: SEED,
    totalSamples: written.length,
    bySplit: {
      reference: labels.splits.reference.length,
      evaluation: labels.splits.evaluation.length,
    },
    byCategory: written.reduce((acc, item) => {
      acc[item.category] = (acc[item.category] ?? 0) + 1;
      return acc;
    }, {}),
    byMimeType: written.reduce((acc, item) => {
      acc[item.mimeType] = (acc[item.mimeType] ?? 0) + 1;
      return acc;
    }, {}),
  };
  fs.writeFileSync(
    path.join(datasetRoot, 'ground-truth/stats.json'),
    `${JSON.stringify(stats, null, 2)}\n`,
  );

  console.log(JSON.stringify(stats, null, 2));
}

main();
