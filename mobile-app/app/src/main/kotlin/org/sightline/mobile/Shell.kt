/** Navigation: a bar at the bottom on upright phones, a rail at the side where the screen is wide or short. */
package org.sightline.mobile

import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.Density
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.union
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import org.sightline.mobile.design.Ink
import org.sightline.mobile.design.SIcon
import org.sightline.mobile.features.AboutScreen
import org.sightline.mobile.features.GeometryScreen
import org.sightline.mobile.features.HistoryScreen
import org.sightline.mobile.features.LiveScreen
import org.sightline.mobile.features.MoreScreen
import org.sightline.mobile.features.OverviewScreen
import org.sightline.mobile.features.ReportsScreen
import org.sightline.mobile.features.RiskScreen
import org.sightline.mobile.features.SafeSpeedScreen
import org.sightline.mobile.features.SessionScreen
import org.sightline.mobile.features.SettingsScreen

private class Tab(val route: String, val label: String, val icon: String)

private val TABS = listOf(Tab("overview", "Overview", "overview"), Tab("live", "Monitor", "live"), Tab("speed", "Safe speed", "speed"), Tab("history", "History", "history"), Tab("more", "More", "more"))

fun NavHostController.openTab(route: String) = navigate(route) {
    popUpTo("overview") { saveState = true }
    launchSingleTop = true
    restoreState = true
}

@Composable
fun Shell(app: App, wanted: String?, done: () -> Unit) {
    val nav = rememberNavController()
    LaunchedEffect(wanted) { if (wanted != null) { nav.openTab(wanted); done() } }
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    val tab = when (route) { null -> "overview"; "session/{id}" -> "history"; in TABS.map { it.route } -> route; else -> "more" }
    val screen = LocalConfiguration.current
    val side = screen.screenWidthDp >= 600 || screen.screenHeightDp < 480
    val go = { t: Tab -> if (t.route == route) Unit else if (t.route == tab) { nav.popBackStack(t.route, false); Unit } else nav.openTab(t.route) }
    if (side) Row(Modifier.fillMaxSize().background(Ink.rail)) {
        NavigationRail(containerColor = Ink.rail, windowInsets = WindowInsets.safeDrawing) {
            TABS.forEach { t ->
                NavigationRailItem(t.route == tab, { go(t) }, { SIcon(t.icon, description = t.label.takeIf { screen.screenHeightDp < 420 }) }, label = if (screen.screenHeightDp >= 420) ({ Text(t.label) }) else null, alwaysShowLabel = false,
                    colors = NavigationRailItemDefaults.colors(Ink.onRail, Ink.onRail, Ink.rail3, Ink.onRail2, Ink.onRail2))
            }
        }
        Box(Modifier.weight(1f).consumeWindowInsets(WindowInsets.displayCutout)) { Screens(app, nav) }
    } else Column(Modifier.fillMaxSize().background(Ink.rail)) {
        Box(Modifier.weight(1f).consumeWindowInsets(WindowInsets.navigationBars)) { Screens(app, nav) }
        NavigationBar(containerColor = Ink.rail, windowInsets = WindowInsets.navigationBars.union(WindowInsets.displayCutout.only(WindowInsetsSides.Horizontal))) {
            TABS.forEach { t ->
                NavigationBarItem(t.route == tab, { go(t) }, { SIcon(t.icon) }, label = { TabLabel(t.label) },
                    colors = NavigationBarItemDefaults.colors(Ink.onRail, Ink.onRail, Ink.rail3, Ink.onRail2, Ink.onRail2))
            }
        }
    }
}

@Composable
private fun Screens(app: App, nav: NavHostController) {
    NavHost(nav, "overview", enterTransition = { androidx.compose.animation.EnterTransition.None }, exitTransition = { androidx.compose.animation.ExitTransition.None }) {
        composable("overview") { OverviewScreen(app, nav) }
        composable("live") { LiveScreen(app, nav) }
        composable("speed") { SafeSpeedScreen(app) }
        composable("history") { HistoryScreen(app, nav) }
        composable("session/{id}", listOf(navArgument("id") { type = NavType.LongType })) { SessionScreen(app, nav, it.arguments!!.getLong("id")) }
        composable("more") { MoreScreen(nav) }
        composable("risk") { RiskScreen(app, nav) }
        composable("geometry") { GeometryScreen(app, nav) }
        composable("reports") { ReportsScreen(app, nav) }
        composable("settings") { SettingsScreen(app, nav) }
        composable("about") { AboutScreen(app, nav) }
    }
}

/** Five names must fit next to each other, so they follow the text size of the phone only as far as a narrow screen allows. */
@Composable
private fun TabLabel(text: String) {
    val d = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(d.density, d.fontScale.coerceAtMost(1.05f))) {
        Text(text, maxLines = 1, softWrap = false, overflow = TextOverflow.Visible, letterSpacing = 0.sp)
    }
}
