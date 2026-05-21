import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { CurrentUser, ORDER_PATTERNS, ORDER_SERVICE } from '@app/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateOrderDto } from './dto/create-order.dto';

/**
 * Order Service'e TCP uzerinden proxy yapan Gateway controller'i.
 * userId, JWT'den alinip servise guvenli sekilde iletilir.
 */
@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(
    @Inject(ORDER_SERVICE) private readonly orderClient: ClientProxy,
  ) {}

  /** POST /orders - Saga akisini baslatir. */
  @Post()
  create(
    @Body() dto: CreateOrderDto,
    @CurrentUser('userId') userId: number,
  ) {
    return this.orderClient.send(ORDER_PATTERNS.CREATE, {
      userId,
      items: dto.items,
    });
  }

  /** GET /orders - kullanicinin siparisleri. */
  @Get()
  findAll(@CurrentUser('userId') userId: number) {
    return this.orderClient.send(ORDER_PATTERNS.FIND_ALL, { userId });
  }

  /** GET /orders/:id - tek siparis (sahiplik kontrolu servis tarafinda). */
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('userId') userId: number,
  ) {
    return this.orderClient.send(ORDER_PATTERNS.FIND_ONE, { id, userId });
  }
}
