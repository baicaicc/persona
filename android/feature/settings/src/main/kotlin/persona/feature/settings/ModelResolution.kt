package persona.feature.settings

import android.content.res.Resources
import persona.core.contracts.api.AgentModel
import persona.core.contracts.api.LocalCLIDefault
import persona.core.contracts.api.ModelPurpose
import persona.core.contracts.api.ProviderModels
import persona.core.contracts.api.ResolvedBinding
import persona.core.domain.models.ModelPanel

internal sealed interface OriginJumpTarget {
    data class Purpose(val id: String) : OriginJumpTarget
    data class Agent(val tab: String) : OriginJumpTarget
    data object Providers : OriginJumpTarget
}

internal fun parseOriginJumpTarget(raw: String?): OriginJumpTarget? {
    val target = raw?.trim().orEmpty()
    if (target.isEmpty()) return null
    if (target == "providers") return OriginJumpTarget.Providers
    if (target.startsWith("purpose:") && target.length > "purpose:".length) {
        return OriginJumpTarget.Purpose(target.removePrefix("purpose:"))
    }
    if (target.startsWith("agent:") && target.length > "agent:".length) {
        return OriginJumpTarget.Agent(target.removePrefix("agent:"))
    }
    return null
}

internal fun resolvedModelDisplay(model: String?, modelName: String?): String? {
    val id = model?.trim().orEmpty()
    val name = modelName?.trim().orEmpty()
    return when {
        name.isNotEmpty() && id.isNotEmpty() && name != id -> "$name ($id)"
        name.isNotEmpty() -> name
        id.isNotEmpty() -> id
        else -> null
    }
}

internal fun resolvedModelDisplay(resolved: ResolvedBinding?): String? =
    resolved?.let { resolvedModelDisplay(it.model, it.modelName) }

internal fun localCliModelDisplay(localDefault: LocalCLIDefault?): String? =
    localDefault?.let { resolvedModelDisplay(it.model, it.modelName) }

internal fun resolvedEffortDisplay(res: Resources, effort: String?): String? =
    effort?.trim()?.takeIf(String::isNotEmpty)?.let { effortDisplayLabel(res, it) }

internal fun findAgentModel(modelId: String?, models: List<AgentModel>): AgentModel? {
    val query = modelId?.trim().orEmpty()
    if (query.isEmpty()) return models.firstOrNull { it.isDefault }
    return models.firstOrNull { candidate ->
        ModelPanel.isCurrentModel(candidate.id, candidate.resolved, query, candidate.aliases)
    }
}

internal fun filteredEffortLevels(
    modelId: String?,
    models: List<AgentModel>,
    resolvedEfforts: List<String>? = null,
    fallback: List<String> = ModelProfileRules.EFFORT_LEVELS,
    currentEffort: String? = null,
): List<String> {
    val matched = findAgentModel(modelId, models)
    val base = when {
        matched != null && matched.efforts.isNotEmpty() -> matched.efforts
        !resolvedEfforts.isNullOrEmpty() -> resolvedEfforts
        else -> fallback
    }
    val cur = currentEffort?.trim().orEmpty()
    return if (cur.isNotEmpty() && cur !in base) base + cur else base
}

internal fun resolvedDefaultEffort(
    modelId: String?,
    models: List<AgentModel>,
    resolved: ResolvedBinding? = null,
    localDefault: LocalCLIDefault? = null,
): String? {
    resolved?.effort?.trim()?.takeIf(String::isNotEmpty)?.let { return it }
    val matched = findAgentModel(modelId, models)
    matched?.defaultEffort?.trim()?.takeIf(String::isNotEmpty)?.let { return it }
    localDefault?.effort?.trim()?.takeIf(String::isNotEmpty)?.let { return it }
    return null
}

/**
 * Resolves the default effort shown for an empty/inherited selection on [purpose] with live [draft] values,
 * never echoing [purpose]'s own saved effort override back as the default when an override is currently saved.
 */
internal fun purposeDefaultEffort(
    purpose: ModelPurpose,
    draftProvider: String,
    draftModel: String,
    modelList: ProviderModels?,
): String? {
    val inheritedUnchanged = purpose.override.effort.isNullOrBlank() &&
        draftProvider.trim() == purpose.override.provider.orEmpty() &&
        draftModel.trim() == purpose.override.model.orEmpty()
    val effectiveForDefault = if (inheritedUnchanged) purpose.effectiveResolved else null
    val effectiveModel = draftModel.trim().ifEmpty {
        if (draftProvider.trim().isEmpty() || draftProvider.trim() == purpose.effective.provider.orEmpty()) {
            purpose.effectiveResolved?.model ?: purpose.effective.model.orEmpty()
        } else {
            ""
        }
    }
    return resolvedDefaultEffort(
        modelId = effectiveModel,
        models = modelList?.models.orEmpty(),
        resolved = effectiveForDefault,
        localDefault = modelList?.localDefault,
    )
}

internal fun followDefaultEffortLabel(
    res: Resources,
    resolvedDefault: String?,
    baseResId: Int = R.string.settings_src_model_follow_default,
    formattedResId: Int = R.string.settings_src_model_follow_default_value,
): String {
    val formatted = resolvedEffortDisplay(res, resolvedDefault) ?: return res.getString(baseResId)
    return res.getString(formattedResId, formatted)
}
