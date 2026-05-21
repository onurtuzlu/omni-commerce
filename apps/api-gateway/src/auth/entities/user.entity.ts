import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * users tablosu (gateway_db).
 * Normalizasyon: tek varlik, e-posta uzerinde benzersiz index (3NF).
 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('uq_users_email', { unique: true })
  @Column({ type: 'varchar', length: 150 })
  email: string;

  @Column({ name: 'full_name', type: 'varchar', length: 100 })
  fullName: string;

  /** bcrypt ile hashlenmis sifre - asla duz metin saklanmaz. */
  @Column({ type: 'varchar', length: 255 })
  password: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
