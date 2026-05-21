import { KafkaOptions, Transport } from '@nestjs/microservices';

/** Virgulle ayrilmis broker listesini diziye cevirir. */
export function parseBrokers(raw: string | undefined): string[] {
  return (raw ?? 'localhost:9092')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
}

export interface KafkaConnectionParams {
  clientId: string;
  brokers: string[];
  groupId: string;
}

/**
 * @nestjs/microservices icin tutarli Kafka transport yapilandirmasi uretir.
 * Hem consumer (microservice) hem de producer (ClientsModule) tarafinda
 * ayni ayarlarin kullanilmasini saglar.
 */
export function buildKafkaOptions(
  params: KafkaConnectionParams,
): KafkaOptions {
  return {
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: params.clientId,
        brokers: params.brokers,
      },
      consumer: {
        groupId: params.groupId,
        allowAutoTopicCreation: true,
      },
      producer: {
        allowAutoTopicCreation: true,
      },
    },
  };
}
