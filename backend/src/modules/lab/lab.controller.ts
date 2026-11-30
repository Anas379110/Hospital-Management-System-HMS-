import { TestOrderResponseDto, PendingTestOrderResponseDto, PendingTestOrderPageResponseDto, PatientResultsPageResponseDto } from './dto/test-order-response.dto';
import { ApiOperation, ApiResponse, ApiExtension, ApiQuery } from '@nestjs/swagger';
import { Body, Controller, Get, Param, Post, Query, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { LabService } from './lab.service';
import { CreateTestOrderDto } from './dto/create-test-order.dto';
import { RecordResultDto } from './dto/record-result.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Audit } from '../../common/decorators/audit.decorator';
import { demoMode } from '../../prisma/workspace-context';
import { decodeLabPendingCursor } from './lab-pending-page';
import { decodePatientResultsCursor } from './patient-results-page';

interface AuthedRequest {
  user: { userId: string; username: string; role: Role; workspace?: string };
}

@ApiTags('lab')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class LabController {
  constructor(private readonly labService: LabService) {}

  @Post('test-orders')
  @Roles(Role.doctor)
  @Audit('TEST_ORDERED', 'TestOrder', true)
  @ApiOperation({"summary": "LabController.create", "description": "Role permissions and service-level limits are described in docs/api/API.md. This annotation does not alter authorization."})
  @ApiExtension('x-roles', ["doctor"])
  @ApiExtension('x-auth', 'roles')
  @ApiResponse({ status: 201, type: TestOrderResponseDto, description: 'Existing service payload. No serialization, role or data selection change.' })
  @ApiResponse({"status": 400, "description": "Invalid request"})
  @ApiResponse({"status": 401, "description": "Missing/expired token, inactive current user, or invalid/expired workspace"})
  @ApiResponse({"status": 403, "description": "Current persisted role is not permitted"})
  @ApiResponse({"status": 429, "description": "Rate limit exceeded"})
  create(@Body() dto: CreateTestOrderDto, @Req() req: AuthedRequest) {
    return this.labService.createOrder(dto, req.user.userId);
  }

  @Get('test-orders/pending')
  @Roles(Role.lab_tech, Role.admin)
  @ApiOperation({"summary": "LabController.pending", "description": "Role permissions and service-level limits are described in docs/api/API.md. This annotation does not alter authorization."})
  @ApiExtension('x-roles', ["lab_tech", "admin"])
  @ApiExtension('x-auth', 'roles')
  @ApiResponse({ status: 200, type: [PendingTestOrderResponseDto], description: 'Existing service payload. No serialization, role or data selection change.' })
  @ApiResponse({"status": 400, "description": "Invalid request"})
  @ApiResponse({"status": 401, "description": "Missing/expired token, inactive current user, or invalid/expired workspace"})
  @ApiResponse({"status": 403, "description": "Current persisted role is not permitted"})
  @ApiResponse({"status": 429, "description": "Rate limit exceeded"})
  pending() {
    return this.labService.pendingOrders();
  }

  @Get('test-orders/pending/page')
  @Roles(Role.lab_tech, Role.admin)
  @ApiOperation({ summary: 'LabController.pendingPage', description: 'Live (ordered_at, id) ordered pending queue, 20 rows per page with hasMore and pendingTotal. The array route is unchanged.' })
  @ApiExtension('x-roles', ['lab_tech', 'admin'])
  @ApiExtension('x-auth', 'roles')
  @ApiQuery({ name: 'cursor', required: false, schema: { type: 'string' }, description: 'Opaque nonsecret continuation (max 1024 characters, enforced by the service); bound to the workspace context for correctness, not authorization.' })
  @ApiResponse({ status: 200, type: PendingTestOrderPageResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid cursor, without value echo.' })
  @ApiResponse({ status: 401, description: 'See docs/api/API.md.' })
  @ApiResponse({ status: 403, description: 'See docs/api/API.md.' })
  @ApiResponse({ status: 429, description: 'See docs/api/API.md.' })
  pendingPage(@Query('cursor') cursor: string | undefined, @Req() req: AuthedRequest) {
    const workspace = demoMode() ? req.user.workspace : undefined;
    if (demoMode() && !workspace) throw new UnauthorizedException();
    return this.labService.pendingOrdersPage(decodeLabPendingCursor(cursor, workspace), workspace);
  }

  @Post('test-orders/:id/result')
  @Roles(Role.lab_tech, Role.admin)
  @Audit('TEST_RESULT_RECORDED', 'TestOrder', true)
  @ApiOperation({"summary": "LabController.recordResult", "description": "Role permissions and service-level limits are described in docs/api/API.md. This annotation does not alter authorization."})
  @ApiExtension('x-roles', ["lab_tech", "admin"])
  @ApiExtension('x-auth', 'roles')
  @ApiResponse({ status: 201, type: TestOrderResponseDto, description: 'Existing service payload. No serialization, role or data selection change.' })
  @ApiResponse({"status": 400, "description": "Invalid request"})
  @ApiResponse({"status": 401, "description": "Missing/expired token, inactive current user, or invalid/expired workspace"})
  @ApiResponse({"status": 403, "description": "Current persisted role is not permitted"})
  @ApiResponse({"status": 429, "description": "Rate limit exceeded"})
  recordResult(@Param('id') id: string, @Body() dto: RecordResultDto, @Req() req: AuthedRequest) {
    return this.labService.recordResult(id, dto, req.user.userId);
  }

  @Get('patients/:id/test-results')
  @Roles(Role.doctor, Role.nurse, Role.admin, Role.lab_tech)
  @ApiOperation({"summary": "LabController.getPatientResults", "description": "Role permissions and service-level limits are described in docs/api/API.md. This annotation does not alter authorization."})
  @ApiExtension('x-roles', ["doctor", "nurse", "admin", "lab_tech"])
  @ApiExtension('x-auth', 'roles')
  @ApiResponse({ status: 200, type: [TestOrderResponseDto], description: 'Existing service payload. No serialization, role or data selection change.' })
  @ApiResponse({"status": 400, "description": "Invalid request"})
  @ApiResponse({"status": 401, "description": "Missing/expired token, inactive current user, or invalid/expired workspace"})
  @ApiResponse({"status": 403, "description": "Current persisted role is not permitted"})
  @ApiResponse({"status": 429, "description": "Rate limit exceeded"})
  getPatientResults(@Param('id') id: string) {
    return this.labService.getPatientResults(id);
  }

  @Get('patients/:id/test-results/page')
  @Roles(Role.doctor, Role.nurse, Role.admin, Role.lab_tech)
  @ApiOperation({ summary: 'LabController.getPatientResultsPage', description: 'Live (completed_at, id) descending completed results for one patient, 20 rows per page with hasMore and resultsTotal. The array route is unchanged.' })
  @ApiExtension('x-roles', ['doctor', 'nurse', 'admin', 'lab_tech'])
  @ApiExtension('x-auth', 'roles')
  @ApiQuery({ name: 'cursor', required: false, schema: { type: 'string' }, description: 'Opaque nonsecret continuation (max 1024 characters, enforced by the service); bound to the patient and workspace context for correctness, not authorization.' })
  @ApiResponse({ status: 200, type: PatientResultsPageResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid cursor, without value echo.' })
  @ApiResponse({ status: 401, description: 'See docs/api/API.md.' })
  @ApiResponse({ status: 403, description: 'See docs/api/API.md.' })
  @ApiResponse({ status: 429, description: 'See docs/api/API.md.' })
  getPatientResultsPage(@Param('id') id: string, @Query('cursor') cursor: string | undefined, @Req() req: AuthedRequest) {
    const workspace = demoMode() ? req.user.workspace : undefined;
    if (demoMode() && !workspace) throw new UnauthorizedException();
    return this.labService.getPatientResultsPage(id, decodePatientResultsCursor(cursor, id, workspace), workspace);
  }
}
