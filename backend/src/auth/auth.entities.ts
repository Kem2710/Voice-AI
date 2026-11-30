import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

@Entity('app_users')
export class AppUser {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 254, unique: true }) email: string;
  @Column({ type: 'varchar', length: 100 }) name: string;
  @Column({ type: 'varchar', length: 255, select: false }) passwordHash: string;
  @Column({ type: 'varchar', length: 10, default: 'USER' }) role: 'USER' | 'ADMIN';
  @Column({ type: 'boolean', default: true }) hasPassword: boolean;
  @Column({ type: 'boolean', default: false }) locked: boolean;
  @Column({ type: 'text', nullable: true }) avatar: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}

@Entity('app_sessions')
export class AppSession {
  @PrimaryColumn({ type: 'varchar', length: 64 }) tokenHash: string;
  @Column({ type: 'uuid' }) userId: string;
  @ManyToOne(() => AppUser, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' }) user: AppUser;
  @Column({ type: 'timestamptz' }) expiresAt: Date;
  @Column({ type: 'timestamptz', nullable: true }) createdAt: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) userAgent: string | null;
}

@Entity('app_oauth_identities')
export class OAuthIdentity {
  @PrimaryColumn({ type: 'varchar', length: 16 }) provider: 'google' | 'facebook';
  @PrimaryColumn({ type: 'varchar', length: 255 }) subject: string;
  @Column({ type: 'uuid' }) userId: string;
  @ManyToOne(() => AppUser, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' }) user: AppUser;
}

@Entity('app_oauth_states')
export class OAuthState {
  @PrimaryColumn({ type: 'varchar', length: 64 }) stateHash: string;
  @Column({ type: 'varchar', length: 16 }) provider: 'google' | 'facebook';
  @Column({ type: 'varchar', length: 128 }) verifier: string;
  @Column({ type: 'varchar', length: 64, nullable: true }) sessionHash: string | null;
  @Column({ type: 'timestamptz' }) expiresAt: Date;
}


@Entity('app_admin_audit')
export class AdminAudit {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) actorId: string;
  @Column({ type: 'uuid' }) targetId: string;
  @Column({ type: 'jsonb' }) before: { role: string; locked: boolean };
  @Column({ type: 'jsonb' }) after: { role: string; locked: boolean };
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
