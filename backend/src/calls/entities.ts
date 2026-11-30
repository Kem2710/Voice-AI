import { AppUser } from '../auth/auth.entities';
import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne,
  PrimaryGeneratedColumn, PrimaryColumn,
} from 'typeorm';

@Entity('calls')
@Index('idx_calls_owner_created_id', ['ownerId', 'createdAt', 'id'])
@Index('idx_calls_created_id', ['createdAt', 'id'])
export class Call {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'uuid', nullable: true })
  ownerId: string | null;

  @ManyToOne(() => AppUser, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'ownerId' })
  owner: AppUser | null;

  @Column({ type: 'varchar', nullable: true })
  customerName: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar' })
  audioFilename: string;

  // PENDING -> PROCESSING -> DONE | FAILED
  @Column({ type: 'varchar', default: 'PENDING' })
  status: string;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  // 0 is the legacy callback format; each new dispatch uses a new generation.
  @Column({ type: 'int', default: 0 })
  summaryAttempt: number;

  @Column({ type: 'timestamptz', nullable: true })
  summaryStartedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

@Entity('transcripts')
export class Transcript {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  callId: number;

  @ManyToOne(() => Call, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'callId' })
  call: Call;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'varchar', nullable: true })
  language: string | null;
}

@Entity('summaries')
export class Summary {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  callId: number;

  @ManyToOne(() => Call, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'callId' })
  call: Call;

  @Column({ type: 'text' })
  summary: string;

  @Column({ type: 'varchar', default: 'neutral' })
  sentiment: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  keywords: string[];
}

@Entity('action_items')
export class ActionItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  callId: number;

  @ManyToOne(() => Call, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'callId' })
  call: Call;

  @Column({ type: 'text' })
  task: string;

  @Column({ type: 'varchar', nullable: true })
  owner: string | null;

  @Column({ type: 'date', nullable: true })
  dueDate: string | null;

  @Column({ type: 'varchar', default: 'OPEN' })
  status: string;
}

@Entity('summary_runs')
export class SummaryRun {
  @PrimaryColumn({ type: 'int' })
  callId: number;

  @ManyToOne(() => Call, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'callId' })
  call: Call;

  @PrimaryColumn({ type: 'int' })
  attempt: number;

  @Column({ type: 'varchar' })
  status: string;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;
}
