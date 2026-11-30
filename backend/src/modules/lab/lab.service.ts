import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { requireActor, writeEntityAudit } from '../../common/transaction-audit';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateTestOrderDto } from './dto/create-test-order.dto';
import { RecordResultDto } from './dto/record-result.dto';
import { PATIENT_RESULTS_PAGE_SIZE, PatientResultsBoundary, encodePatientResultsCursor } from './patient-results-page';
import { LAB_PENDING_PAGE_SIZE, LabPendingBoundary, encodeLabPendingCursor } from './lab-pending-page';

@Injectable()
export class LabService {
  constructor(private readonly prisma: PrismaService) {}

  // FR-7.1
  async createOrder(dto: CreateTestOrderDto, orderedBy: string) {
    return this.prisma.$transaction(async tx => {
    await requireActor(tx, orderedBy, [Role.doctor]);
    await tx.$queryRaw(Prisma.sql`SELECT id FROM encounters WHERE id = ${dto.encounterId} FOR UPDATE`);
    // Require the encounter to belong to the selected fictional patient.
    // patientId وencounterId كانا يُقبَلان بلا أي تحقق من ترابطهما فعلياً —
    // إدخال خاطئ (أو متعمَّد) كان يمكن أن يُنسب نتيجة فحص لمريض غير صحيح.
    const encounter = await tx.encounter.findUnique({ where: { id: dto.encounterId } });
    if (!encounter || encounter.deletedAt) {
      throw new NotFoundException({
        error: { code: 'ENCOUNTER_NOT_FOUND', message: 'الزيارة الطبية غير موجودة', details: [] },
      });
    }
    if (encounter.doctorId !== orderedBy) throw new ForbiddenException({ error: { code: 'FORBIDDEN_ENCOUNTER_WRITE', message: 'لا يمكنك تعديل زيارة طبيب آخر', details: [] } });
    if (encounter.patientId !== dto.patientId) {
      throw new BadRequestException({
        error: {
          code: 'PATIENT_ENCOUNTER_MISMATCH',
          message: 'الزيارة المحددة لا تخص هذا المريض — تحقق من صحة المعرِّفات',
          details: [],
        },
      });
    }

    const order = await tx.testOrder.create({
      data: {
        patientId: dto.patientId,
        encounterId: dto.encounterId,
        orderedBy,
        testType: dto.testType,
        testName: dto.testName,
      },
    });
    await writeEntityAudit(tx, orderedBy, 'TEST_ORDERED', 'TestOrder', null, order);
    return order;
    });
  }

  // FR-7.2
  async pendingOrders() {
    return this.prisma.$transaction(async tx => {
      // Fixed typed literal avoids Prisma's text-to-enum cast preventing a
      // partial-index plan behind RLS. Transaction-local workspace scope still
      // applies to this tagged query and to relation hydration below.
      const ids = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT id FROM test_orders
        WHERE status = 'pending'::"TestOrderStatus"
        ORDER BY ordered_at ASC
      `);
      if (ids.length === 0) return [];
      return tx.testOrder.findMany({
        where: { id: { in: ids.map(row => row.id) } },
        include: { patient: { select: { fullName: true, mrn: true } }, orderedByUser: { select: { fullName: true } } },
        orderBy: { orderedAt: 'asc' },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  // FR-7.2 paged, additive. Order is (ordered_at, id) so the cursor is stable for equal timestamps.
  // Live read: rows inserted after a boundary appear on later pages; completed rows leave the queue.
  async pendingOrdersPage(after?: LabPendingBoundary, workspace?: string) {
    return this.prisma.$transaction(async tx => {
      const keyset = after === undefined
        ? Prisma.empty
        : Prisma.sql`AND (ordered_at, id) > (${after.orderedAt}::timestamp(3), ${after.id})`;
      const rows = await tx.$queryRaw<{ id: string; ts: string }[]>(Prisma.sql`
        SELECT id, to_char(ordered_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS ts FROM test_orders
        WHERE status = 'pending'::"TestOrderStatus" ${keyset}
        ORDER BY ordered_at ASC, id ASC
        LIMIT ${LAB_PENDING_PAGE_SIZE + 1}
      `);
      const totals = await tx.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) AS n FROM test_orders WHERE status = 'pending'::"TestOrderStatus"`);
      const pendingTotal = Number(totals[0]?.n ?? 0);
      const hasMore = rows.length > LAB_PENDING_PAGE_SIZE;
      const pageRows = rows.slice(0, LAB_PENDING_PAGE_SIZE);
      const found = pageRows.length === 0 ? [] : await tx.testOrder.findMany({
        where: { id: { in: pageRows.map(row => row.id) } },
        include: { patient: { select: { fullName: true, mrn: true } }, orderedByUser: { select: { fullName: true } } },
      });
      const byId = new Map(found.map(order => [order.id, order]));
      const items = pageRows.flatMap(row => { const order = byId.get(row.id); return order ? [order] : []; });
      const last = pageRows[pageRows.length - 1];
      return { items, hasMore, nextCursor: hasMore ? encodeLabPendingCursor({ orderedAt: last.ts, id: last.id }, workspace) : null, pendingTotal };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  private async findOrderOrThrow(id: string) {
    const order = await this.prisma.testOrder.findUnique({ where: { id } });
    if (!order) {
      throw new NotFoundException({
        error: { code: 'TEST_ORDER_NOT_FOUND', message: 'طلب الفحص غير موجود', details: [] },
      });
    }
    return order;
  }

  // FR-7.3
  async recordResult(id: string, dto: RecordResultDto, completedBy: string) {
    return this.prisma.$transaction(async tx => {
    await requireActor(tx, completedBy, [Role.lab_tech, Role.admin]);
    await tx.$queryRaw(Prisma.sql`SELECT id FROM test_orders WHERE id = ${id} FOR UPDATE`);
    const order = await tx.testOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException({ error: { code: 'TEST_ORDER_NOT_FOUND', message: 'طلب الفحص غير موجود', details: [] } });
    if (order.status !== 'pending') {
      throw new ConflictException({
        error: {
          code: 'TEST_ORDER_ALREADY_PROCESSED',
          message: 'تم التعامل مع هذا الطلب مسبقاً',
          details: [{ currentStatus: order.status }],
        },
      });
    }

    const after = await tx.testOrder.update({
      where: { id },
      data: {
        result: dto.result,
        resultNotes: dto.resultNotes,
        status: 'completed',
        completedBy,
        completedAt: new Date(),
      },
    });
    await writeEntityAudit(tx, completedBy, 'TEST_RESULT_RECORDED', 'TestOrder', order, after);
    return after;
    });
  }

  // FR-7.4
  async getPatientResults(patientId: string) {
    return this.prisma.testOrder.findMany({
      where: { patientId, status: 'completed' },
      orderBy: { completedAt: 'desc' },
    });
  }

  // FR-7.4 paged, additive. Order is (COALESCE(completed_at, ordered_at) DESC, id DESC) so the cursor is stable for equal timestamps.
  // A legacy completed row with a null completed_at is never hidden: it sorts by ordered_at and the UI shows that date.
  // Live read: results completed after a boundary was issued sort before it and appear after a restart.
  async getPatientResultsPage(patientId: string, after?: PatientResultsBoundary, workspace?: string) {
    return this.prisma.$transaction(async tx => {
      const keyset = after === undefined
        ? Prisma.empty
        : Prisma.sql`AND (COALESCE(completed_at, ordered_at), id) < (${after.completedAt}::timestamp(3), ${after.id})`;
      const rows = await tx.$queryRaw<{ id: string; ts: string }[]>(Prisma.sql`
        SELECT id, to_char(COALESCE(completed_at, ordered_at), 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS ts FROM test_orders
        WHERE patient_id = ${patientId} AND status = 'completed'::"TestOrderStatus" ${keyset}
        ORDER BY COALESCE(completed_at, ordered_at) DESC, id DESC
        LIMIT ${PATIENT_RESULTS_PAGE_SIZE + 1}
      `);
      const totals = await tx.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) AS n FROM test_orders WHERE patient_id = ${patientId} AND status = 'completed'::"TestOrderStatus"`);
      const resultsTotal = Number(totals[0]?.n ?? 0);
      const hasMore = rows.length > PATIENT_RESULTS_PAGE_SIZE;
      const pageRows = rows.slice(0, PATIENT_RESULTS_PAGE_SIZE);
      const found = pageRows.length === 0 ? [] : await tx.testOrder.findMany({ where: { id: { in: pageRows.map(row => row.id) } } });
      const byId = new Map(found.map(order => [order.id, order]));
      const items = pageRows.flatMap(row => { const order = byId.get(row.id); return order ? [order] : []; });
      const last = pageRows[pageRows.length - 1];
      return { items, hasMore, nextCursor: hasMore ? encodePatientResultsCursor({ completedAt: last.ts, id: last.id }, patientId, workspace) : null, resultsTotal };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
