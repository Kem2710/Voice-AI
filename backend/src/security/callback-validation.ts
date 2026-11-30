import { BadRequestException } from '@nestjs/common';
type Schema = { type: string; nullable?: boolean; enum?: string[]; minimum?: number; maximum?: number; properties?: Record<string, Schema>; required?: string[]; items?: Schema };
const schemas: Record<string, Schema> = {
  "complaint": {
    "type": "OBJECT",
    "properties": {
      "is_complaint": {
        "type": "BOOLEAN"
      },
      "title": {
        "type": "STRING"
      },
      "category": {
        "type": "STRING",
        "enum": [
          "giao hang",
          "san pham",
          "thanh toan",
          "thai do",
          "khac"
        ]
      },
      "priority": {
        "type": "STRING",
        "enum": [
          "low",
          "medium",
          "high",
          "urgent"
        ]
      },
      "escalate": {
        "type": "BOOLEAN"
      },
      "description": {
        "type": "STRING"
      }
    },
    "required": [
      "is_complaint",
      "title",
      "category",
      "priority",
      "escalate",
      "description"
    ]
  },
  "lead": {
    "type": "OBJECT",
    "properties": {
      "name": {
        "type": "STRING",
        "nullable": true
      },
      "phone": {
        "type": "STRING",
        "nullable": true
      },
      "interest": {
        "type": "STRING",
        "nullable": true
      },
      "score": {
        "type": "INTEGER",
        "minimum": 0,
        "maximum": 100
      },
      "notes": {
        "type": "STRING",
        "nullable": true
      }
    },
    "required": [
      "name",
      "phone",
      "interest",
      "score",
      "notes"
    ]
  },
  "quality": {
    "type": "OBJECT",
    "properties": {
      "score_total": {
        "type": "INTEGER",
        "minimum": 0,
        "maximum": 100
      },
      "criteria": {
        "type": "ARRAY",
        "items": {
          "type": "OBJECT",
          "properties": {
            "name": {
              "type": "STRING",
              "enum": [
                "Chào hỏi",
                "Thấu cảm",
                "Giải quyết vấn đề",
                "Tuân thủ kịch bản",
                "Chốt và cảm ơn"
              ]
            },
            "score": {
              "type": "INTEGER",
              "minimum": 0,
              "maximum": 20
            },
            "comment": {
              "type": "STRING"
            }
          },
          "required": [
            "name",
            "score",
            "comment"
          ]
        }
      },
      "forbidden_words_found": {
        "type": "ARRAY",
        "items": {
          "type": "STRING"
        }
      },
      "customer_sentiment": {
        "type": "STRING",
        "enum": [
          "positive",
          "neutral",
          "negative"
        ]
      },
      "summary": {
        "type": "STRING"
      }
    },
    "required": [
      "score_total",
      "criteria",
      "forbidden_words_found",
      "customer_sentiment",
      "summary"
    ]
  },
  "summary": {
    "type": "OBJECT",
    "properties": {
      "transcript": {
        "type": "STRING"
      },
      "language": {
        "type": "STRING",
        "nullable": true
      },
      "summary": {
        "type": "STRING"
      },
      "sentiment": {
        "type": "STRING",
        "enum": [
          "positive",
          "neutral",
          "negative"
        ]
      },
      "keywords": {
        "type": "ARRAY",
        "items": {
          "type": "STRING"
        }
      },
      "action_items": {
        "type": "ARRAY",
        "items": {
          "type": "OBJECT",
          "properties": {
            "task": {
              "type": "STRING"
            },
            "owner": {
              "type": "STRING",
              "nullable": true
            },
            "due_date": {
              "type": "STRING",
              "nullable": true
            }
          },
          "required": [
            "task",
            "owner",
            "due_date"
          ]
        }
      }
    },
    "required": [
      "transcript",
      "language",
      "summary",
      "sentiment",
      "keywords",
      "action_items"
    ]
  }
};
const invalid = (): never => { throw new BadRequestException('Payload AI không hợp lệ.'); };
function validate(v: unknown, s: Schema): unknown {
  if (v === null && s.nullable) return null;
  if (s.type === 'OBJECT') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return invalid();
    const b = v as Record<string, unknown>; const out: Record<string, unknown> = {};
    for (const key of s.required ?? []) { if (!Object.prototype.hasOwnProperty.call(b,key)) return invalid(); out[key] = validate(b[key],s.properties![key]); }
    return out;
  }
  if (s.type === 'ARRAY') { if (!Array.isArray(v) || v.length > 500) return invalid(); return v.map(x => validate(x,s.items!)); }
  if (s.type === 'STRING') { if (typeof v !== 'string' || v.length > 120000 || v.includes('\u0000') || (s.enum && !s.enum.includes(v))) return invalid(); return v; }
  if (s.type === 'INTEGER') { if (typeof v !== 'number' || !Number.isInteger(v) || v < (s.minimum ?? -Infinity) || v > (s.maximum ?? Infinity)) return invalid(); return v; }
  if (s.type === 'BOOLEAN') { if (typeof v !== 'boolean') return invalid(); return v; }
  return invalid();
}
export function validateCallback(flow: string, body: unknown): Record<string, any> {
  if (!Object.prototype.hasOwnProperty.call(schemas,flow)) return invalid();
  const p = validate(body, schemas[flow]) as Record<string, any>;
  if (flow === 'quality') {
    const names = ['Chào hỏi','Thấu cảm','Giải quyết vấn đề','Tuân thủ kịch bản','Chốt và cảm ơn'];
    if (p.criteria.length === 0) { if (p.score_total !== 0 || p.summary !== 'Không có lời thoại') return invalid(); }
    else if (p.criteria.length !== 5 || p.criteria.some((x: any,i: number)=>x.name!==names[i]) || p.criteria.reduce((a:number,x:any)=>a+x.score,0)!==p.score_total) return invalid();
  }
  if (flow === 'complaint' && p.is_complaint && (!p.title.trim() || p.title.length > 100 || !p.description.trim())) return invalid();
  if (flow === 'summary') for (const item of p.action_items) {
    if (!item.task.trim()) return invalid();
    if (item.due_date !== null) { const d = new Date(item.due_date+'T00:00:00Z'); if (!/^\d{4}-\d{2}-\d{2}$/.test(item.due_date) || !Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==item.due_date) return invalid(); }
  }
  return p;
}
export function failureMessage(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid();
  const error = (body as Record<string, unknown>).error;
  if (error === undefined) return 'Lỗi không rõ';
  if (typeof error !== 'string' || error.length > 500 || error.includes('\u0000')) return invalid();
  return error;
}
