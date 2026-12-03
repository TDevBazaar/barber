using System.Security.Claims;
using BookingPlatform.Api.Entities;
using Microsoft.AspNetCore.Mvc;

namespace BookingPlatform.Api.Controllers;

public static class ControllerExtensions
{
    public static Guid? GetBusinessId(this ControllerBase controller)
    {
        var claim = controller.User.FindFirstValue("business_id");
        if (Guid.TryParse(claim, out var id)) return id;

        // Si es SuperAdmin puede inspeccionar/gestionar un negocio específico vía header X-Business-Id
        if (controller.User.IsInRole(Roles.SuperAdmin))
        {
            var header = controller.Request.Headers["X-Business-Id"].FirstOrDefault();
            if (Guid.TryParse(header, out var headerId)) return headerId;
        }

        return null;
    }

    public static Guid? GetUserId(this ControllerBase controller)
    {
        var claim = controller.User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(claim, out var id) ? id : null;
    }

    /// <summary>
    /// Devuelve el Id del cliente logueado solo si su token pertenece al negocio indicado.
    /// </summary>
    public static Guid? GetCustomerIdFor(this ControllerBase controller, Guid businessId)
    {
        if (!controller.User.IsInRole("Customer")) return null;
        var biz = controller.User.FindFirstValue("business_id");
        if (!Guid.TryParse(biz, out var bizId) || bizId != businessId) return null;
        var cust = controller.User.FindFirstValue("customer_id");
        return Guid.TryParse(cust, out var custId) ? custId : null;
    }
}
