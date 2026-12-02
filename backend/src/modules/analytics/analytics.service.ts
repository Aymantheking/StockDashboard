import { getFinancialAnalytics } from "./financial-analytics"
import { getOperationalAnalytics, prepareOperationalAnalytics } from "./operational-analytics"
import { Injectable } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { Repository } from "typeorm"
import { AuthenticatedUser } from "../../common/authenticated-request"
import { canViewDivision, canViewPart } from "../../common/division-access"
import { Collaborator } from "../collaborators/collaborator.entity"
import { Part } from "../parts/part.entity"
import { Purchase } from "../purchases/purchase.entity"
import { PartRequest } from "../requests/part-request.entity"
import { SettingsService } from "../settings/settings.service"

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Part)
    private readonly partsRepository: Repository<Part>,
    @InjectRepository(Collaborator)
    private readonly collaboratorsRepository: Repository<Collaborator>,
    @InjectRepository(PartRequest)
    private readonly requestsRepository: Repository<PartRequest>,
    @InjectRepository(Purchase)
    private readonly purchasesRepository: Repository<Purchase>,
    private readonly settingsService: SettingsService
  ) {}

  async getSummary(user: AuthenticatedUser) {
    let [parts, collaborators, requests, purchases, lowStockThreshold] =
      await Promise.all([
        this.partsRepository.find(),
        this.collaboratorsRepository.find({ select: { id: true, name: true, division: true, group: true } }),
        this.requestsRepository.find({
          relations: { part: true, collaborator: true },
          select: {
            id: true, collaboratorId: true, status: true, requestType: true, quantity: true,
            part: { id: true, name: true, assignedDivision: true },
            collaborator: { id: true, division: true },
          },
        }),
        this.purchasesRepository.find({
          select: {
            id: true, itemName: true, category: true, supplierName: true, division: true,
            status: true, quantity: true, unitPrice: true, totalPrice: true,
            receivedDate: true, updatedAt: true, createdAt: true,
          },
        }),
        this.settingsService.getLowStockThreshold(),
      ])

    parts = parts.filter(part => canViewPart(part, user))
    collaborators = collaborators.filter(collaborator => canViewDivision(collaborator.division, user))
    requests = requests.filter(request => canViewDivision(request.collaborator?.division, user) && canViewPart(request.part, user))
    purchases = purchases.filter(purchase => canViewDivision(purchase.division, user))

    const prepared = prepareOperationalAnalytics(parts, requests, lowStockThreshold)
    // Choose the financial period before grouping the operational response.
    const financialAnalytics = getFinancialAnalytics(purchases)
    return {
      ...getOperationalAnalytics(prepared, collaborators),
      ...financialAnalytics,
    }
  }
}
