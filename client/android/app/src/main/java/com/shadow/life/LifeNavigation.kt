package com.shadow.life

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.Image
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute

private data class DockItem(val label:String,val route:Any,val icon:ImageVector)

@kotlinx.serialization.Serializable internal data object ForeignMoneyRoute
@kotlinx.serialization.Serializable internal data class DishCatalogRoute(val merchant:String="",val query:String="",val on:String="")
@kotlinx.serialization.Serializable internal data class DishStatsRoute(val merchant:String="",val on:String="")

@kotlinx.serialization.Serializable internal data object HealthArchiveRoute
@kotlinx.serialization.Serializable internal data object IntervalEventsRoute
@kotlinx.serialization.Serializable internal data object PersonalRecordsRoute
@kotlinx.serialization.Serializable internal data object ReturnCasesRoute
@kotlinx.serialization.Serializable internal data class PriceBookRoute(val product:String="")
@kotlinx.serialization.Serializable internal data class MerchantRecordsRoute(val merchant:String,val months:Int,val scope:String,val category:String)

@Composable fun LifeApp(session:ProductSession?,viewModel:NativeLifeViewModel,appearance:Appearance,statusMessage:String?,pendingShare:SharePayload?,notificationAuthorization:String?,openInboxNonce:Long,scaleSettings:ScaleProfileSettings,onAcceptShare:(SharePayload)->Unit,onDiscardShare:()->Unit,onDismissStatus:()->Unit,onAppearance:(Appearance)->Unit,onLogin:()->Unit,onLogout:()->Unit,onHealthSync:()->Unit,onSamsungSync:()->Unit,onScale:()->Unit,onSaveScale:(ScaleProfileSettings)->Unit,onNotificationPermission:()->Unit,onCancelScale:()->Unit,pendingEntry:LifeEntry?=null,onEntryOpened:()->Unit={}){
  var captureNotice by remember{mutableStateOf<String?>(null)}
  val feedback=remember{SnackbarHostState()}
  LaunchedEffect(captureNotice){captureNotice?.let{feedback.showSnackbar(it);captureNotice=null}}
  LaunchedEffect(statusMessage){statusMessage?.let{feedback.showSnackbar(it);onDismissStatus()}}
  val nav=key(session?.accountId){rememberNavController()};var composerOpen by rememberSaveable{mutableStateOf(false)};var composerSeed by remember{mutableStateOf<CaptureSeed?>(null)};var assistantMode by rememberSaveable{mutableStateOf(false)}
  var assistantReference by remember(session?.accountId){mutableStateOf<ResourceRef?>(null)}
  var assistantTitle by rememberSaveable{mutableStateOf<String?>(null)}
  var pendingMealPhoto by remember{mutableStateOf<RecordSummary?>(null)}
  val mealPhotoPicker=rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()){uri->val record=pendingMealPhoto;pendingMealPhoto=null;if(uri!=null&&record!=null)viewModel.attachMealPhoto(record,uri)}
  fun openComposer(seed:CaptureSeed?=null){assistantReference=null;assistantTitle=null;viewModel.editAgain();assistantMode=false;composerSeed=seed;composerOpen=true;if(seed?.kind==CaptureKind.Refund)viewModel.loadRefundCandidates("")}
  fun openNotificationTarget(target:NotificationTarget){
    if(target.kind=="library_item")nav.openRecord(LifeDomain.Library,target.id)
    else{
      target.on?.take(7)?.let(viewModel::selectMoneyPeriod)
      nav.navigate(WorkspaceRoute(LifeDomain.Money.name,if(target.kind=="use_cycle")"supplies" else "recurring",target.id))
    }
  }
  LaunchedEffect(session?.accountId){composerOpen=false;composerSeed=null;if(session==null)viewModel.deactivateAccount() else viewModel.activateAccount(session.accountId)}
  LaunchedEffect(session?.accountId,notificationAuthorization){if(session!=null&&notificationAuthorization!=null)viewModel.registerNotificationDevice(notificationAuthorization)}
  if(session==null){SignInScreen(statusMessage,onLogin);return}
  val entry by nav.currentBackStackEntryAsState()
  val navigationReady = entry != null
  LaunchedEffect(session.accountId,openInboxNonce,navigationReady){
    if(navigationReady && openInboxNonce>0){viewModel.refreshInbox();nav.navigate(InboxRoute){launchSingleTop=true}}
  }
  LaunchedEffect(session.accountId,pendingEntry,navigationReady){
    if(!navigationReady)return@LaunchedEffect
    when(pendingEntry){
      LifeEntry.Home->nav.popBackStack(TodayRoute,false)
      LifeEntry.QuickRecord->openComposer()
      LifeEntry.Services->nav.navigate(FeaturesRoute){launchSingleTop=true}
      null->return@LaunchedEffect
    }
    onEntryOpened()
  }
  fun openModule(module:LifeModule,tab:String?=null){
    if(tab!=null)module.domain?.takeUnless{it==LifeDomain.Library}?.let{viewModel.loadWorkspace(it)}
    nav.openLifeModule(module,tab)
  }
  val moduleNavigation=LifeModuleNavigation(
    ::openModule,{nav.navigate(FeaturesRoute){launchSingleTop=true}},
    {kind->openComposer(kind?.let(::defaultCaptureSeed))},{nav.navigate(SettingsRoute())},
    {viewModel.refreshInbox();nav.navigate(InboxRoute)},{nav.navigate(ConnectionsRoute)}
  )
  val destination=entry?.destination
  val root=destination?.hasRoute<TodayRoute>()==true||destination?.hasRoute<RecordsRoute>()==true||destination?.hasRoute<PlansRoute>()==true
  Scaffold(containerColor=MaterialTheme.colorScheme.background,snackbarHost={SnackbarHost(feedback)},topBar={OfflineReadBanner(session.accountId){viewModel.refreshToday();viewModel.reloadWorkspace();viewModel.refreshTimeline();viewModel.refreshLibrary()}},bottomBar={Column{LiveCaptureBar(session.accountId){tab->nav.navigate(ActivityCaptureRoute(tab)){launchSingleTop=true}};if(root)LifeDock(
    selected=when{destination?.hasRoute<RecordsRoute>()==true->"记录";destination?.hasRoute<PlansRoute>()==true->"计划";destination?.hasRoute<LibraryRoute>()==true->"资料";else->"生活"},
    onRoute={route->nav.navigate(route){popUpTo(nav.graph.findStartDestination().id){saveState=true};launchSingleTop=true;restoreState=true}},
    onCapture={openComposer()})}
  }){outer->Box(Modifier.fillMaxSize().padding(top=outer.calculateTopPadding(),bottom=outer.calculateBottomPadding()).consumeWindowInsets(outer)){
    val directoryBack:(()->Unit)?=if(entry!=null&&nav.previousBackStackEntry?.destination?.hasRoute<FeaturesRoute>()==true)({nav.popBackStack();Unit}) else null
    CompositionLocalProvider(LocalDirectoryBack provides directoryBack,LocalLifeModuleNavigation provides moduleNavigation,LocalLifeMenu provides listOf("服务中心" to {nav.navigate(FeaturesRoute)},"提醒与收件箱" to {viewModel.refreshInbox();nav.navigate(InboxRoute)}),LocalLifeAssistant provides {assistantReference=null;assistantTitle=null;assistantMode=true;composerSeed=null;viewModel.editAgain();composerOpen=true;viewModel.openAssistant()}){
    val workspaceContent:@Composable (WorkspaceRoute)->Unit={route->
      val domain=LifeDomain.valueOf(route.domain)
        val visibleOverview=if(viewModel.workspaceDomain==domain)viewModel.workspaceOverview else LoadState.Loading
        val visibleWorkspace=if(viewModel.workspaceDomain==domain)viewModel.workspace else LoadState.Loading
        LaunchedEffect(domain){viewModel.enterWorkspace(domain)}
        val detail:(LifeDomain,String,String)->Unit={d,id,title->viewModel.loadDetail(d,id);nav.openRecord(d,id)}
        val capture:(CaptureKind)->Unit={kind->openComposer(defaultCaptureSeed(kind))}
        when(domain){
          LifeDomain.Health->HealthReferenceProvider(session.accountId,scaleSettings){HealthWorkspaceScreen(
            session.accountId,visibleOverview,visibleWorkspace,viewModel.deviceSyncStatus,viewModel.queueStatus,SamsungHealthBridge.available(),
            {viewModel.reloadWorkspace()},viewModel::loadMoreWorkspace,{nav.popBackStack()},detail,capture,onHealthSync,onSamsungSync,onScale,
            {nav.navigate(SettingsRoute())},{date->nav.navigate(WorkspaceRoute(LifeDomain.Meals.name,"day/$date"))},route.tab,viewModel.releaseHistory,viewModel::loadReleaseHistory,{nav.navigate(HealthArchiveRoute)},{date,days->nav.navigate(WellnessRoute(date,days))},{TrainingMenuWorkspace(session.accountId,viewModel.trainingPlans,viewModel.trainingSubmit,viewModel::refreshTrainingPlans,viewModel::saveTraining,viewModel::resetTrainingSubmit)},readRevision=viewModel.readRevision(domain)
          )}
          LifeDomain.Meals->HealthReferenceProvider(session.accountId,scaleSettings){MealsWorkspaceScreen(
            visibleOverview,visibleWorkspace,viewModel.assetPreviews,viewModel::loadAssetPreview,
            {viewModel.reloadWorkspace()},viewModel::loadMoreWorkspace,{nav.popBackStack()},detail,{date,type->openComposer(defaultCaptureSeed(CaptureKind.Meal).copy(date=date,option=type,contextId="day/$date/$type"))},{record->pendingMealPhoto=record;mealPhotoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))},viewModel.mealPhotoSubmit,{viewModel.loadConsumptionStats();nav.navigate(ConsumptionStatsRoute)},viewModel.mealPlanningSubmit,viewModel::saveMealPlan,viewModel::buildShoppingList,viewModel::updateShoppingItem,viewModel::setFoodStock,viewModel::saveImportedRecipe,viewModel::resetMealPlanningSubmit,initialTab=route.tab,accountId=session.accountId,onCopyMeal={record,date->val meal=record.meal;if(meal!=null)openComposer(defaultCaptureSeed(CaptureKind.Meal).copy(date=date,option=meal.mealType,contextId="copy/${record.id}/$date",mealItems=meal.reusableFoods.ifEmpty{meal.foods.map{MealDraftItem(it.name,it.quantity.orEmpty(),it.unit.orEmpty())}}))},onDishCatalog={date->nav.navigate(DishCatalogRoute(on=date)){launchSingleTop=true}},onDishStats={date->nav.navigate(DishStatsRoute(on=date)){launchSingleTop=true}},onReview={date->nav.navigate(WellnessRoute(date))},onPriceBook={nav.navigate(PriceBookRoute())},focusStockId=route.focus,onHealthDay={date->nav.navigate(WorkspaceRoute(LifeDomain.Health.name,"day/$date"))},onStockPurchase={id->nav.openRecord(LifeDomain.Money,id)},readRevision=viewModel.readRevision(domain)
          )}
          LifeDomain.Money->MoneyWorkspaceScreen(
            visibleOverview,visibleWorkspace,{viewModel.loadWorkspace(domain,it)},{viewModel.reloadWorkspace()},viewModel::loadMoreWorkspace,
            {nav.popBackStack()},detail,capture,route.tab,viewModel.moneyPlanningSubmit,viewModel::setBudget,viewModel::setRecurringPlan,viewModel::setSpendingIntent,viewModel::setUseCycle,viewModel::recordConsumableUse,viewModel::setOccurrenceState,viewModel::resetMoneyPlanningSubmit,
            viewModel.serviceCards,viewModel.selectedServiceCard,viewModel.serviceCardSubmit,viewModel::loadServiceCards,viewModel::loadMoreServiceCards,viewModel::openServiceCard,viewModel::closeServiceCard,viewModel::loadOlderServiceCardUses,viewModel::saveServiceCard,viewModel::recordServiceCardUse,viewModel::resetServiceCardSubmit,
            viewModel.moneyImportMonth,viewModel.moneyImportReview,viewModel.moneyImportSubmit,viewModel::loadMoneyImportMonth,viewModel::openMoneyImportBatch,viewModel::resolveMoneyImport,viewModel.moneyPeriod,viewModel::selectMoneyPeriod,route.focus,onCapturedOrders={nav.navigate(ActivityCaptureRoute("订单"))},
            onOrderStats={nav.navigate(ConsumptionStatsRoute)},onPriceBook={nav.navigate(PriceBookRoute())},onReturns={nav.navigate(ReturnCasesRoute)},
            refundCandidates=viewModel.refundCandidates,onSearchRefunds=viewModel::loadRefundCandidates,importPendingId=viewModel.moneyImportPendingId,accountId=session.accountId,
            importFileState=viewModel.importFileState,onStageImportFile=viewModel::stageMoneyStatement,
            bulkImportState=viewModel.bulkImportState,onBulkImport=viewModel::confirmMoneyCandidates,onForeign={nav.navigate(ForeignMoneyRoute)},readRevision=viewModel.readRevision(domain)
          )
          LifeDomain.Travel->TravelWorkspaceScreen(
            visibleOverview,visibleWorkspace,{viewModel.reloadWorkspace()},viewModel::loadMoreWorkspace,{nav.popBackStack()},detail,capture,route.tab,viewModel::selectTravelTrip,{seed->openComposer(seed)},viewModel.submit,viewModel::saveTravelDay,viewModel::editAgain,viewModel::saveTravelChecklist,viewModel.offlineItinerary,viewModel::prepareOfflineItinerary,session.accountId,{id,title,date->nav.navigate(DetailRoute(LifeDomain.Travel.name,id,title,travelDate=date))}
          )
          else->WorkspaceScreen(domain,visibleOverview,visibleWorkspace,viewModel.deviceSyncStatus,viewModel.queueStatus,SamsungHealthBridge.available(),{viewModel.loadWorkspace(domain,it)},{viewModel.reloadWorkspace()},viewModel::loadMoreWorkspace,{nav.popBackStack()},detail,capture,onHealthSync,onSamsungSync,onScale,{nav.navigate(SettingsRoute())})
        }
    }
    NavHost(navController=nav,startDestination=TodayRoute){
      composable<TodayRoute>{LaunchedEffect(Unit){viewModel.refreshInbox()};TodayVisualScreen(session.accountId,viewModel.today,viewModel.homeHealth,viewModel.deviceSyncStatus,viewModel.queueStatus,SamsungHealthBridge.available(),{viewModel.refreshToday();viewModel.refreshHomeHealth();viewModel.refreshTrainingPlans()},{domain,tab->openModule(LifeModule.forDomain(domain),tab.takeIf{it.isNotBlank()})},{openModule(LifeModule.Items)},{nav.navigate(PlansRoute())},{openModule(LifeModule.Library)},{domain,id,title->if(id.startsWith("capture:"))nav.navigate(CaptureSourceRoute(id.removePrefix("capture:")))else{viewModel.loadDetail(domain,id);nav.openRecord(domain,id)}},{nav.navigate(RecordsRoute())},{viewModel.refreshInbox();nav.navigate(InboxRoute)},{nav.navigate(FeaturesRoute)},{kind->openComposer(defaultCaptureSeed(kind))},onHealthSync,onSamsungSync,onScale,{nav.navigate(ConnectionsRoute)},{nav.navigate(SettingsRoute())},viewModel.trainingPlans,{nav.navigate(TrainingRoute())},{nav.navigate(ActivityCaptureRoute())},{nav.navigate(ActivityCaptureRoute("订单"))},onCancelScale,viewModel.inbox,viewModel::refreshInbox,::openNotificationTarget)}
      composable<TrainingRoute>{trainingEntry->
        Scaffold(topBar={Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal=12.dp),verticalAlignment=Alignment.CenterVertically){LifeBackButton{nav.popBackStack()};Text("训练",style=MaterialTheme.typography.titleLarge)}}){padding->
          Column(Modifier.fillMaxSize().padding(padding).verticalScroll(androidx.compose.foundation.rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            TrainingMenuWorkspace(session.accountId,viewModel.trainingPlans,viewModel.trainingSubmit,viewModel::refreshTrainingPlans,viewModel::saveTraining,viewModel::resetTrainingSubmit,trainingEntry.toRoute<TrainingRoute>().tab)
          }
        }
      }
      composable<CaptureSourceRoute>{back->CaptureSourceScreen(session.accountId,back.toRoute<CaptureSourceRoute>().id){nav.popBackStack()}}
      composable<ActivityCaptureRoute>{captureEntry->ActivityCaptureScreen(session.accountId,{nav.popBackStack()},{id->nav.navigate(CaptureSourceRoute(id))},captureEntry.toRoute<ActivityCaptureRoute>().tab,{id->nav.navigate(DetailRoute(LifeDomain.Money.name,id,"采集订单账目"))})}
      composable<RecordsRoute>{recordsEntry->LaunchedEffect(Unit){viewModel.ensureRecords()};RecordsVisualScreen(viewModel.timeline,viewModel.searchResults,viewModel::refreshTimeline,viewModel::loadMoreTimeline,viewModel::search,viewModel::loadMoreSearch,viewModel::clearSearch,{domain,id,title->if(id.startsWith("capture:"))nav.navigate(CaptureSourceRoute(id.removePrefix("capture:")))else{viewModel.loadDetail(domain,id);nav.openRecord(domain,id)}},{openComposer()},{nav.navigate(ConnectionsRoute)},{nav.navigate(SettingsRoute())},viewModel.selectedDay,viewModel.day,viewModel.memories,viewModel::loadDay,viewModel::loadMoreDay,{entry->if(entry.kind=="activity_capture")nav.navigate(CaptureSourceRoute(entry.id))else when(entry.domain){"items"->nav.navigate(OwnedItemDetailRoute(entry.recordId?:entry.id));"plans"->nav.navigate(PlanDetailRoute(entry.recordId?:entry.id));else->{val domain=LifeDomain.entries.firstOrNull{it.name.equals(entry.domain,true)}?:LifeDomain.Library;viewModel.loadDetail(domain,entry.recordId?:entry.id);nav.openRecord(domain,entry.recordId?:entry.id)}}},onActivity={nav.navigate(ActivityCaptureRoute())},recordsView=viewModel.recordsView,onRecordsView=viewModel::changeRecordsView,initialQuery=recordsEntry.toRoute<RecordsRoute>().query,accountId=session.accountId,
          onIntervals={nav.navigate(IntervalEventsRoute)},onPersonal={nav.navigate(PersonalRecordsRoute)},onFilter=viewModel::filterTimeline)
      }
      composable<PersonalAgentRoute>{PersonalAgentScreen(session.accountId,viewModel.personalFoundation,viewModel.personalSubmit,viewModel::refreshPersonalFoundation,viewModel::savePersonalFoundation,{nav.popBackStack()})}
      composable<PlansRoute>{planEntry->LaunchedEffect(Unit){viewModel.refreshPlans()};PlansVisualScreen(
        viewModel.plans,viewModel.planningMessage,viewModel::refreshPlans,
        {plan->nav.navigate(PlanDetailRoute(plan.id))},{item->nav.navigate(OwnedItemDetailRoute(item.id))},{review->nav.navigate(ReviewDetailRoute(review.id))},
        {agenda->when(agenda.targetKind){"project"->nav.navigate(PlanDetailRoute(agenda.targetId));"money_occurrence"->{viewModel.selectMoneyPeriod(agenda.dueOn.take(7));nav.navigate(WorkspaceRoute(LifeDomain.Money.name,"recurring",agenda.targetId))};"health_habit"->{viewModel.loadWorkspace(LifeDomain.Health);nav.navigate(WorkspaceRoute(LifeDomain.Health.name))}}},
        viewModel::updateAgenda,{kind->openComposer(defaultCaptureSeed(kind))},{viewModel.refreshPlans();nav.navigate(ItemsRoute)},{nav.navigate(ConnectionsRoute)},{nav.navigate(SettingsRoute())}
      ,onTraining={nav.navigate(TrainingRoute())},onGoals={nav.navigate(PersonalAgentRoute)},goals={PersonalAgentScreen(session.accountId,viewModel.personalFoundation,viewModel.personalSubmit,viewModel::refreshPersonalFoundation,viewModel::savePersonalFoundation,{},embedded=true)},initialReviews=planEntry.toRoute<PlansRoute>().reviews,onRange=viewModel::selectAgendaRange)}
      composable<LibraryRoute>{LaunchedEffect(Unit){viewModel.ensureLibrary()};LibraryVisualScreen(viewModel.library,viewModel::refreshLibrary,viewModel::loadMoreLibrary,{domain,id,title->if(id.startsWith("capture:"))nav.navigate(CaptureSourceRoute(id.removePrefix("capture:")))else{viewModel.loadDetail(domain,id);nav.openRecord(domain,id)}},{kind->openComposer(defaultCaptureSeed(kind))},{nav.navigate(ConnectionsRoute)},{nav.navigate(SettingsRoute())},session.accountId)}
      composable<WorkspaceRoute>{backStack->workspaceContent(backStack.toRoute<WorkspaceRoute>())}
      composable<HealthModuleRoute>{backStack->LifeModuleEntry(backStack,LifeDomain.Health,workspaceContent)}
      composable<MealsModuleRoute>{backStack->LifeModuleEntry(backStack,LifeDomain.Meals,workspaceContent)}
      composable<MoneyModuleRoute>{backStack->LifeModuleEntry(backStack,LifeDomain.Money,workspaceContent)}
      composable<TravelModuleRoute>{backStack->LifeModuleEntry(backStack,LifeDomain.Travel,workspaceContent)}
      composable<DishStatsRoute>{entry->
        val route=entry.toRoute<DishStatsRoute>()
        val context=LocalContext.current
        val repository=remember(session.accountId){NativeLifeRepository(context,context.applicationContext as ShadowApp)}
        DishStatisticsScreen(route.merchant,route.on,{nav.popBackStack()},
          {id->openPlanningRelated(nav,viewModel,"meal",id)},{merchant,on->
            val previous=nav.previousBackStackEntry?.destination?.hasRoute<DishCatalogRoute>()==true
            if(previous&&merchant==route.merchant&&on==route.on.ifBlank{java.time.LocalDate.now().toString()})nav.popBackStack()
            else nav.navigate(DishCatalogRoute(merchant=merchant,on=on)){launchSingleTop=true}
          },repository::dishStatistics)
      }
      composable<DishCatalogRoute>{entry->
        val route=entry.toRoute<DishCatalogRoute>()
        DishCatalogScreen(session.accountId,route.merchant,route.query,route.on,{nav.popBackStack()},
          {merchant->nav.navigate(DishStatsRoute(merchant,route.on)){launchSingleTop=true}},
          {link->openPlanningRelated(nav,viewModel,link.kind,link.id)})
      }
      composable<DetailRoute>{backStack->val route=backStack.toRoute<DetailRoute>();val domain=LifeDomain.valueOf(route.domain);LaunchedEffect(route.id){viewModel.loadDetail(domain,route.id)};key(route.domain,route.id){val context=LocalContext.current;val store=remember(session.accountId){UiDraftStore(context,session.accountId)};CompositionLocalProvider(LocalUiDraftScope provides UiDraftScope(store,"detail/${route.domain}/${route.id}/${(viewModel.detail as? LoadState.Ready)?.value?.revision?:0}")){DetailScreen(route.title,viewModel.detail,viewModel.submit,{viewModel.loadDetail(domain,route.id)},{nav.popBackStack()},{link->openPlanningRelated(nav,viewModel,link.kind,link.id)},{action->openComposer(action.seed)},viewModel::correct,viewModel::editAgain,{assetId->viewModel.queueLibraryVision(route.id,assetId)},viewModel::retryLibraryVision,viewModel::saveTravelDay,(viewModel.workspaceOverview as? LoadState.Ready)?.value.let{(it as? WorkspaceOverview.Travel)?.placeItems.orEmpty()},accountId=session.accountId,originalPage=route.originalPage,initialTravelDate=route.travelDate,
        onAskRecord={ref,title->
          if(viewModel.assistant !is LoadState.Loading){
            val previous=(viewModel.assistantFor(ref) as? LoadState.Ready)?.value?.threadId
            if(previous==null)viewModel.startNewAssistantThread() else viewModel.selectAssistantThread(previous)
            assistantReference=ref;assistantTitle=title;assistantMode=true;composerSeed=null;composerOpen=true
            viewModel.refreshAssistantThreads()
          }
        },assistantStatus=viewModel::assistantFor,onComparePrice={nav.navigate(PriceBookRoute(it))},onDishCatalog={merchant,query->nav.navigate(DishCatalogRoute(merchant,query)){launchSingleTop=true}})}}}
      composable<PlanDetailRoute>{backStack->val route=backStack.toRoute<PlanDetailRoute>();LaunchedEffect(route.id){viewModel.loadPlanDetail(route.id)};PlanDetailScreen(viewModel.planDetail,{viewModel.loadPlanDetail(route.id)},{kind,id->openPlanningRelated(nav,viewModel,kind,id)},{nav.popBackStack()},viewModel::saveProjectAction,viewModel.projectActionSubmit)}
      composable<OwnedItemDetailRoute>{backStack->val route=backStack.toRoute<OwnedItemDetailRoute>();LaunchedEffect(route.id){viewModel.loadOwnedItemDetail(route.id)};OwnedItemDetailScreen(viewModel.ownedItemDetail,{viewModel.loadOwnedItemDetail(route.id)},{kind,id->openPlanningRelated(nav,viewModel,kind,id)},{nav.popBackStack()})}
      composable<ReviewDetailRoute>{backStack->val route=backStack.toRoute<ReviewDetailRoute>();LaunchedEffect(route.id){viewModel.loadReviewDetail(route.id)};ReviewDetailScreen(viewModel.reviewDetail,{viewModel.loadReviewDetail(route.id)},{evidence->openReviewEvidence(nav,viewModel,evidence)},{nav.popBackStack()})}
      composable<WellnessRoute>{entry->
        WellnessScreen(session.accountId,{nav.popBackStack()},
          {date->nav.navigate(WorkspaceRoute(LifeDomain.Meals.name,"day/$date"))},
          {id->viewModel.loadDetail(LifeDomain.Health,id);nav.openRecord(LifeDomain.Health,id)},entry.toRoute<WellnessRoute>().date,entry.toRoute<WellnessRoute>().days,
          {domain,id->viewModel.loadDetail(domain,id);nav.openRecord(domain,id)})
      }
      composable<ForeignMoneyRoute>{
        LifeFullScreen("外币与分摊",{nav.popBackStack()}){
          NativeForeignMoney(session.accountId,viewModel.workspaceOverview,
            {id->nav.openRecord(LifeDomain.Money,id)},{id->nav.openRecord(LifeDomain.Travel,id)})
        }
      }
      composable<HealthArchiveRoute>{
        HealthArchiveScreen(session.accountId,{nav.popBackStack()}){id,page->nav.navigate(DetailRoute(LifeDomain.Library.name,id,"体检报告",page))}
      }
      composable<ReturnCasesRoute>{
        ReturnCasesScreen(session.accountId,{nav.popBackStack()},{id->nav.openRecord(LifeDomain.Money,id)})
      }
      composable<PriceBookRoute>{entry->PriceBookScreen(session.accountId,{nav.popBackStack()},{id->nav.openRecord(LifeDomain.Money,id)},initialProduct=entry.toRoute<PriceBookRoute>().product)}
      composable<MerchantRecordsRoute>{entry->
        val route=entry.toRoute<MerchantRecordsRoute>()
        MerchantRecordsScreen(session.accountId,route.merchant,route.months,route.scope,route.category,{nav.popBackStack()}){id->nav.openRecord(LifeDomain.Money,id)}
      }
      composable<PersonalRecordsRoute>{
        LifeFullScreen("生活记录与复盘",{nav.popBackStack()}){
          LazyColumn{item{PersonalRecordsCard(session.accountId,standalone=true)}}
        }
      }
      composable<IntervalEventsRoute>{
        LifeFullScreen("上次是什么时候",{nav.popBackStack()}){
          LazyColumn{item{IntervalEventsCard(session.accountId,initiallyOpen=true)}}
        }
      }
      composable<FeaturesRoute>{FeaturesScreen({kind->openComposer(defaultCaptureSeed(kind))},{domain,tab->if(domain==LifeDomain.Library)nav.navigate(LibraryRoute) else nav.navigate(WorkspaceRoute(domain.name,tab))},{nav.navigate(PlansRoute())},onHealthSync,onSamsungSync,onScale,{nav.popBackStack()},{route->nav.navigate(route)},{query->nav.navigate(RecordsRoute(query))},session.accountId,{record->if(record.id.startsWith("capture:"))nav.navigate(CaptureSourceRoute(record.id.removePrefix("capture:")))else{viewModel.loadDetail(record.domain,record.detailId?:record.id);nav.openRecord(record.domain,record.detailId?:record.id)}})}
      composable<SettingsRoute>{entry->SettingsScreen(session,appearance,viewModel.queueStatus,viewModel.deviceSyncStatus,scaleSettings,onAppearance,onHealthSync,onSamsungSync,onScale,onSaveScale,viewModel::retryQueue,viewModel::clearTerminalQueue,onLogout,{nav.popBackStack()},{nav.navigate(ConnectionsRoute)},{viewModel.refreshInbox();nav.navigate(InboxRoute)},initialTab=entry.toRoute<SettingsRoute>().section)}
      composable<ConnectionsRoute>{ProjectDirectoryScreen(viewModel.projectLinks,viewModel::refreshProjectLinks){nav.popBackStack()}}
      composable<InboxRoute>{InboxScreen(viewModel.inbox,viewModel::refreshInbox,viewModel::loadMoreInbox,viewModel::updateNotification,viewModel::setNotificationPreferences,onNotificationPermission,::openNotificationTarget){nav.popBackStack()}}
      composable<ItemsRoute>{LaunchedEffect(Unit){viewModel.refreshPlans()};ItemsWorkspaceScreen(viewModel.plans,viewModel::refreshPlans,{nav.popBackStack()},{item->nav.navigate(OwnedItemDetailRoute(item.id))},{kind->openComposer(defaultCaptureSeed(kind))},session.accountId)}
      composable<ConsumptionStatsRoute>{LaunchedEffect(Unit){viewModel.loadConsumptionStats()};ConsumptionStatsScreen(viewModel.consumptionStats,viewModel::loadConsumptionStats,{nav.popBackStack()},{merchant,months,scope,category->nav.navigate(MerchantRecordsRoute(merchant,months,scope,category))},{product->nav.navigate(PriceBookRoute(product))})}
    }
    }
  }}
  if(pendingShare!=null)ShareIngressDialog(pendingShare,viewModel.shareImport,{onAcceptShare(pendingShare)},onDiscardShare)
  val draftContext=LocalContext.current
  val draftStore=remember(session.accountId){UiDraftStore(draftContext,session.accountId)}
  CompositionLocalProvider(LocalUiDraftScope provides UiDraftScope(draftStore,"capture")){
  LifeComposerHost(composerOpen,composerSeed,viewModel.submit,viewModel.assistant,viewModel.assistantHistory,viewModel.assistantThreads,viewModel.currentAssistantThreadId,viewModel.refundCandidates,viewModel::loadOlderAssistantMessages,viewModel::selectAssistantThread,viewModel::startNewAssistantThread,viewModel::loadRefundCandidates,{composerOpen=false;composerSeed=null;viewModel.editAgain();if(viewModel.assistant !is LoadState.Loading)viewModel.clearAssistant()},{viewModel.submit(it)},{message->viewModel.askLife(message,assistantReference)},viewModel::editAgain,{composerOpen=false;nav.navigate(ActivityCaptureRoute())},startWithAssistant=assistantMode,onSavedMessage={captureNotice=it},
    onOpenAssistant={assistantMode=true;viewModel.openAssistant()},referenceTitle=assistantTitle)
  }
}

private fun androidx.navigation.NavHostController.openRecord(domain:LifeDomain,id:String){
  val route=DetailRoute(domain.name,id,"${domain.label()}详情")
  if(!popBackStack(route,inclusive=false))navigate(route){launchSingleTop=true}
}

private fun defaultCaptureSeed(kind:CaptureKind)=CaptureSeed(kind=kind,date=java.time.LocalDate.now().toString(),option=when(kind){CaptureKind.Expense->"expense";CaptureKind.Purchase->"offline_purchase";CaptureKind.Meal->"other";CaptureKind.Health->"weight";CaptureKind.OwnedItem->"owned";CaptureKind.Project->"active";CaptureKind.Library->"note";else->""})

private fun openPlanningRelated(nav:androidx.navigation.NavHostController,viewModel:NativeLifeViewModel,kind:String,id:String){
  when(kind){
    "activity_capture"->nav.navigate(CaptureSourceRoute(id)){launchSingleTop=true}
    "travel_workspace"->{viewModel.selectTravelTrip(id);nav.navigate(WorkspaceRoute(LifeDomain.Travel.name,"itinerary"))}
    "trip"->{viewModel.loadDetail(LifeDomain.Travel,id);nav.openRecord(LifeDomain.Travel,id)}
    "library_item"->{viewModel.loadDetail(LifeDomain.Library,id);nav.openRecord(LifeDomain.Library,id)}
    "money_entry"->{viewModel.loadDetail(LifeDomain.Money,id);nav.openRecord(LifeDomain.Money,id)}
    "health_measurement","health_workout","health_workout_session","health_record"->{viewModel.loadDetail(LifeDomain.Health,id);nav.openRecord(LifeDomain.Health,id)}
    "purchase"->{viewModel.loadDetail(LifeDomain.Money,id);nav.openRecord(LifeDomain.Money,id)}
    "meal"->{viewModel.loadDetail(LifeDomain.Meals,id);nav.openRecord(LifeDomain.Meals,id)}
    "project"->nav.navigate(PlanDetailRoute(id)){launchSingleTop=true}
    "recipe"->{viewModel.loadWorkspace(LifeDomain.Meals);nav.navigate(WorkspaceRoute(LifeDomain.Meals.name,"planning"))}
    "use_cycle"->nav.navigate(WorkspaceRoute(LifeDomain.Money.name,"supplies",id)){launchSingleTop=true}
    "food_stock_lot"->nav.navigate(WorkspaceRoute(LifeDomain.Meals.name,"stock",id)){launchSingleTop=true}
    "owned_item"->nav.navigate(OwnedItemDetailRoute(id)){launchSingleTop=true}
  }
}

private fun openReviewEvidence(nav:androidx.navigation.NavHostController,viewModel:NativeLifeViewModel,evidence:ReviewEvidence){
  val domain=when(evidence.kind){"money_entry"->LifeDomain.Money;"meal"->LifeDomain.Meals;"health_measurement","health_workout_session"->LifeDomain.Health;"library_item"->LifeDomain.Library;else->null}
  if(domain!=null){viewModel.loadDetail(domain,evidence.id);nav.openRecord(domain,evidence.id)}
  else if(evidence.kind=="owned_item")nav.navigate(OwnedItemDetailRoute(evidence.id))
}

@Composable private fun ShareIngressDialog(payload:SharePayload,state:LoadState<Int>?,onAccept:()->Unit,onDiscard:()->Unit){AlertDialog(onDismissRequest={},title={Text("收存到资料库")},text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)){Text("这份分享将归属当前登录账号。") ;payload.text?.let{Text(it.take(180),maxLines=4,color=MaterialTheme.colorScheme.onSurfaceVariant)};if(payload.uris.isNotEmpty())Text("${payload.uris.size} 个附件会复制到加密队列");if(state is LoadState.Failed)Text(state.message,color=MaterialTheme.colorScheme.error)}},dismissButton={TextButton(onClick=onDiscard,enabled=state !is LoadState.Loading){Text("放弃")}},confirmButton={Button(onClick=onAccept,enabled=state !is LoadState.Loading){Text(if(state is LoadState.Loading)"正在收存…" else "确认收存")}})}

@Composable private fun LifeDock(selected:String,onRoute:(Any)->Unit,onCapture:()->Unit){
  val items=listOf(DockItem("生活",TodayRoute,Icons.Default.Home),DockItem("日程",PlansRoute(),Icons.Default.DateRange),DockItem("记录",RecordsRoute(),Icons.AutoMirrored.Filled.List))
  NavigationBar(containerColor=MaterialTheme.colorScheme.surface,tonalElevation=0.dp){
    items.forEach{item->NavigationBarItem(selected=selected==item.label||(selected=="计划"&&item.label=="日程"),onClick={onRoute(item.route)},icon={Icon(item.icon,null)},label={Text(if(item.label=="生活")"概览" else item.label)})}
    NavigationBarItem(selected=false,onClick=onCapture,icon={Icon(Icons.Default.Add,null)},label={Text("快记")})
  }
}

@Composable private fun SignInScreen(message:String?,onLogin:()->Unit) {
  Box(Modifier.fillMaxSize().padding(28.dp),contentAlignment=Alignment.Center) {
    Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(18.dp)) {
      Surface(Modifier.size(72.dp),shape=RoundedCornerShape(24.dp),color=colorResource(R.color.life_icon_background)) {
        Box(contentAlignment=Alignment.Center) {
          Image(painterResource(R.drawable.ic_life_mark),contentDescription=null,modifier=Modifier.size(52.dp))
        }
      }
      Text("Shadow Life",style=MaterialTheme.typography.headlineLarge)
      Text("你的生活事实、计划与资料，在一个原生空间里。",color=MaterialTheme.colorScheme.onSurfaceVariant)
      message?.let{Text(it,color=MaterialTheme.colorScheme.error)}
      Button(onClick=onLogin,Modifier.fillMaxWidth().heightIn(min=56.dp),colors=ButtonDefaults.buttonColors(containerColor=MaterialTheme.colorScheme.secondary,contentColor=MaterialTheme.colorScheme.onSecondary)){Text("使用 Shadow 账号继续")}
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SettingsScreen(
  session:ProductSession,
  appearance:Appearance,
  queueState:LoadState<QueueSummary>,
  deviceStatus:DeviceSyncStatus,
  scaleSettings:ScaleProfileSettings,
  onAppearance:(Appearance)->Unit,
  onHealthSync:()->Unit,
  onSamsungSync:()->Unit,
  onScale:()->Unit,
  onSaveScale:(ScaleProfileSettings)->Unit,
  onRetryQueue:()->Unit,
  onClearQueue:()->Unit,
  onLogout:()->Unit,
  onBack:()->Unit,
  onProjects:()->Unit,
  onInbox:()->Unit,
  initialTab:String
){
  var settingsTab by rememberSaveable(initialTab){mutableStateOf(initialTab)}
  var confirmClear by remember{mutableStateOf(false)};var editScale by remember{mutableStateOf(false)}
  Scaffold(
    topBar={TopAppBar(title={Text("设置")},navigationIcon={LifeBackButton(onBack)})}
  ){padding->
    Column(
      Modifier.fillMaxSize().padding(padding).padding(20.dp).verticalScroll(androidx.compose.foundation.rememberScrollState()),
      verticalArrangement=Arrangement.spacedBy(20.dp)
    ){
      LifeTabs(settingsTab,{settingsTab=it},listOf("general" to "通用","devices" to "设备","sync" to "同步","connections" to "提醒与连接"))
      if(settingsTab=="general"){
      LifeSection("账号"){
        LifeCard{
          Text(session.displayName?.takeUnless{it.isBlank()||it.equals("null",ignoreCase=true)}?:"已登录",style=MaterialTheme.typography.titleMedium)
          Text("Shadow Identity",color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
      }
      LifeSection("外观"){
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()){
          Appearance.entries.forEachIndexed{index,value->
            SegmentedButton(
              selected=appearance==value,
              onClick={onAppearance(value)},
              shape=SegmentedButtonDefaults.itemShape(index,Appearance.entries.size)
            ){
              Text(when(value){Appearance.Dark->"深色";Appearance.Light->"日间";Appearance.System->"系统"})
            }
          }
        }
      }
      }
      if(settingsTab=="sync"){LifeSection("同步与离线队列"){
        val handoffContext=LocalContext.current
        var handoffIssue by remember { mutableStateOf<String?>(null) }
        if(handoffContext.packageName==LIFE_SOURCE_PACKAGE) {
          OutlinedButton(onClick={
            handoffIssue=runCatching {
              check(handoffTrusted(handoffContext,LIFE_TARGET_PACKAGE)){"请安装受信任签名的 Shadow 主应用。"}
              handoffContext.startActivity(android.content.Intent().setClassName(LIFE_TARGET_PACKAGE,"com.shadow.app.life.LifeHandoffActivity"))
            }.exceptionOrNull()?.let{"请安装支持本机交接、且签名受信任的 Shadow 主应用。"}
          }){Text("把本机数据交接到 Shadow")}
          handoffIssue?.let{Text(it)}
        }
        when(queueState){
          LoadState.Loading->CircularProgressIndicator()
          is LoadState.Failed->SectionError(queueState.message,onRetryQueue)
          is LoadState.Empty->Text(queueState.reason)
          is LoadState.Ready->{
            val value=queueState.value
            LifeCard{
              Text("${value.waiting} 项待发送 · ${value.reconciling} 项核对中",style=MaterialTheme.typography.titleMedium)
              Text(
                "${value.attachments} 个加密附件 · ${value.failed} 项需处理",
                color=if(value.failed>0)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant
              )
              if(value.failures.isNotEmpty()){
                HorizontalDivider()
                value.failures.forEach{issue->
                  Text("${queueSourceLabel(issue.source)} · ${issue.count} 项",style=MaterialTheme.typography.titleSmall)
                  Text(queueIssueLabel(issue.reason),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
              }
              Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                TextButton(onClick=onRetryQueue,enabled=value.failed+value.reconciling+value.waiting+value.attachments>0){
                  Text(if(value.failed+value.reconciling>0)"重试同步" else "立即发送")
                }
                TextButton(onClick={confirmClear=true},enabled=value.terminal>0){Text("清理已结束项目")}
              }
            }
          }
        }
      }
      }
      if(settingsTab=="devices")DeviceSyncPanel(deviceStatus,queueState,SamsungHealthBridge.available(),onHealthSync,onSamsungSync,onScale,{editScale=true})
      if(settingsTab=="connections")LifeSection("连接"){
        OutlinedButton(onClick=onInbox,Modifier.fillMaxWidth().heightIn(min=52.dp)){Text("提醒与收件箱")}
        Text(if(scaleSettings.profile()!=null)"体成分档案已配置${if(scaleSettings.hasS400Key)" · S400 bindkey 已配置" else ""}" else "未配置完整档案时仍保存体重与阻抗，不推测体脂",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        OutlinedButton(onClick=onProjects,Modifier.fillMaxWidth().heightIn(min=52.dp)){Text("股票、博客与其他项目")}
      }
      Text("退出后待上传内容仍按当前账号加密保留。",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
      TextButton(onClick=onLogout,Modifier.fillMaxWidth()){Text("退出 Life",color=MaterialTheme.colorScheme.error)}
    }
  }
  if(confirmClear){
    AlertDialog(
      onDismissRequest={confirmClear=false},
      title={Text("清理已结束项目？")},
      text={Text("将删除已提交、失败或被阻止的本地队列记录和对应终态附件；待发送与核对中的内容不会删除。")},
      dismissButton={TextButton(onClick={confirmClear=false}){Text("取消")}},
      confirmButton={TextButton(onClick={confirmClear=false;onClearQueue()}){Text("确认清理",color=MaterialTheme.colorScheme.error)}}
    )
  }
  if(editScale)ScaleSettingsDialog(scaleSettings,{editScale=false;onSaveScale(it)},{editScale=false})
}

private fun queueSourceLabel(source:String)=when(source){
  "samsung"->"Samsung Health"
  "scale"->"小米体脂秤"
  "health_connect"->"Health Connect"
  "capture"->"活动与采集"
  "money"->"消费"
  "attachment"->"附件"
  else->"生活记录"
}

private fun queueIssueLabel(reason:String)=when(reason){
  "permission"->"当前账号缺少写入权限，恢复权限后可重试"
  "conflict"->"与云端现有版本冲突，请先刷新对应记录"
  "validation"->"服务器无法接受数据格式，请检查客户端版本或原记录"
  "too_large"->"内容超过上传大小限制"
  "file_missing"->"本机原件已不可读取，可从原处重新收存"
  "key_unavailable"->"本机无法解密这条记录或附件"
  "transport","service_unavailable"->"网络或服务暂不可用，恢复后可重试"
  "unverified"->"尚未核对到提交回执，可重试核对"
  "server_rejected"->"服务器拒绝了上传，可重试确认"
  else->"旧版本未保存失败原因，重试后可查看新的结果"
}

@Composable private fun ScaleSettingsDialog(current:ScaleProfileSettings,onSave:(ScaleProfileSettings)->Unit,onDismiss:()->Unit){
  var sex by remember(current){mutableStateOf(current.sex)};var birth by remember(current){mutableStateOf(current.birthDate)};var height by remember(current){mutableStateOf(current.heightCm)};var key by remember(current){mutableStateOf(current.s400Bindkey)}
  AlertDialog(onDismissRequest=onDismiss,title={Text("体脂秤设置")},text={Column(verticalArrangement=Arrangement.spacedBy(10.dp)){Text("档案仅用于兼容旧 Health 的小米 BIA 趋势公式；bindkey 使用系统 Keystore 加密保存。",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant);Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){FilterChip(sex=="male",{sex="male"},{Text("男")});FilterChip(sex=="female",{sex="female"},{Text("女")})};OutlinedTextField(birth,{birth=it},label={Text("生日 YYYY-MM-DD")},singleLine=true);OutlinedTextField(height,{height=it},label={Text("身高 cm")},singleLine=true);OutlinedTextField(key,{key=it.trim()},label={Text("S400 bindkey（体脂秤 2 留空）")},singleLine=true,visualTransformation=androidx.compose.ui.text.input.PasswordVisualTransformation())}},dismissButton={TextButton(onClick=onDismiss){Text("取消")}},confirmButton={Button(onClick={onSave(ScaleProfileSettings(sex,birth,height,key))}){Text("保存")}})
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable private fun InboxScreen(state:LoadState<InboxSnapshot>,onRetry:()->Unit,onLoadMore:()->Unit,onUpdate:(String,String)->Unit,onPreferences:(Boolean)->Unit,onPermission:()->Unit,onTarget:(NotificationTarget)->Unit,onBack:()->Unit){
  Scaffold(topBar={TopAppBar(title={Text("提醒与收件箱")},navigationIcon={LifeBackButton(onBack)})}){padding->
    LazyColumn(Modifier.fillMaxSize().padding(padding),contentPadding=PaddingValues(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
      item{
        var settings by rememberSaveable{mutableStateOf(false)}
        TextButton(onClick={settings=!settings}){Text(if(settings)"收起提醒设置" else "提醒设置")}
        val preferences=(state as? LoadState.Ready)?.value?.preferences
        if(settings&&preferences!=null)LifeCard{
          Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
            Text("系统通知",Modifier.weight(1f))
            Switch(preferences.enabled,{enabled->onPreferences(enabled);if(enabled)onPermission()})
          }
          preferences.quietStart?.let{Text("静默时段 "+it+" — "+preferences.quietEnd)}
          if(preferences.enabled)TextButton(onClick=onPermission){Text("检查系统通知权限")}
        }
      }
      item{StateContent(state,onRetry){}}
      if(state is LoadState.Ready){
        items(state.value.items,key={it.id}){item->
          LifeCard(onClick=item.target?.let{target->{onTarget(target)}}){
            Row(verticalAlignment=Alignment.Top){
              Column(Modifier.weight(1f)){
                Text(item.title,style=MaterialTheme.typography.titleMedium,
                  fontWeight=if(item.readState=="unread")androidx.compose.ui.text.font.FontWeight.SemiBold else androidx.compose.ui.text.font.FontWeight.Normal)
                Text(item.body,color=MaterialTheme.colorScheme.onSurfaceVariant)
                Text(notificationStateLabel(item),style=MaterialTheme.typography.bodySmall)
              }
              Box{
                var menu by remember{mutableStateOf(false)}
                IconButton(onClick={menu=true}){Icon(Icons.Default.MoreVert,"提醒操作")}
                DropdownMenu(menu,{menu=false}){
                  if(item.readState=="unread")DropdownMenuItem(text={Text("标为已读")},onClick={menu=false;onUpdate(item.id,"mark_read")})
                  DropdownMenuItem(text={Text("关闭提醒")},onClick={menu=false;onUpdate(item.id,"dismiss")})
                }
              }
            }
            if(item.state!="snoozed")TextButton(onClick={onUpdate(item.id,"snooze")}){Text("稍后 1 小时")}
          }
        }
        if(state.value.nextCursor!=null)item{TextButton(onClick=onLoadMore,Modifier.fillMaxWidth()){Text("加载更多提醒")}}
      }
    }
  }
}

private fun notificationStateLabel(item:NotificationItem)=when(item.deliveryState){"ready"->"现在可处理";"scheduled"->"计划于 ${item.scheduledAt}";"quiet"->"静默时段后提醒";"disabled"->"仅保留在收件箱";"snoozed"->"已稍后提醒";else->item.deliveryState}

@OptIn(ExperimentalMaterial3Api::class)
@Composable private fun ProjectDirectoryScreen(state:LoadState<List<ProjectLinkItem>>,onRetry:()->Unit,onBack:()->Unit){
  val context=LocalContext.current;var launchError by remember{mutableStateOf<String?>(null)}
  LaunchedEffect(Unit){onRetry()}
  Scaffold(containerColor=MaterialTheme.colorScheme.background,topBar={TopAppBar(title={Column{Text("其他项目");Text("股票研究与博客创作",style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}},navigationIcon={LifeBackButton(onBack)})}){padding->
    LazyColumn(Modifier.fillMaxSize().padding(padding),contentPadding=PaddingValues(horizontal=20.dp,vertical=12.dp),verticalArrangement=Arrangement.spacedBy(14.dp)){
      item{Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(24.dp),color=MaterialTheme.colorScheme.surfaceVariant.copy(alpha=.48f)){Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){Text("从 Life 直接到达",style=MaterialTheme.typography.titleLarge);Text("Foliant 保留行情、组合和研究；Garden 保留草稿、编辑和发布。两个项目使用各自的 Shadow Identity 会话。",color=MaterialTheme.colorScheme.onSurfaceVariant);Text("Life 不会把访问令牌放进链接。",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)}}}
      launchError?.let{message->item{Text(message,color=MaterialTheme.colorScheme.error)}}
      when(state){
        LoadState.Loading->item{CircularProgressIndicator()}
        is LoadState.Empty->item{Text(state.reason,color=MaterialTheme.colorScheme.onSurfaceVariant)}
        is LoadState.Failed->item{LifeCard{Text(state.message,color=MaterialTheme.colorScheme.error);TextButton(onClick=onRetry){Text("重试")}}}
        is LoadState.Ready->items(state.value.sortedBy{it.order},key={it.id}){item->ProjectLink(item){launchError=if(launchProject(context,item))null else "没有可用的浏览器，请检查系统设置后重试。"}}
      }
    }
  }
}

@Composable private fun ProjectLink(item:ProjectLinkItem,onOpen:()->Unit){
  val configured=item.state=="configured"&&projectUrl(item)!=null
  val tone=when(item.icon){"chart-line"->MaterialTheme.colorScheme.primary;"notebook-pen"->Color(0xFFFFB56B);else->MaterialTheme.colorScheme.primary}
  val action=if(configured)Modifier.clickable(role=Role.Button,onClick=onOpen) else Modifier
  Surface(Modifier.fillMaxWidth().then(action),shape=RoundedCornerShape(24.dp),color=tone.copy(alpha=.10f),border=BorderStroke(1.dp,tone.copy(alpha=.34f))){
    Row(Modifier.padding(18.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(14.dp)){
      Surface(Modifier.size(52.dp),shape=RoundedCornerShape(17.dp),color=tone.copy(alpha=.18f)){Box(contentAlignment=Alignment.Center){Text(if(item.icon=="chart-line")"股" else if(item.icon=="notebook-pen")"文" else "项",style=MaterialTheme.typography.titleLarge,color=tone)}}
      Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(3.dp)){Text(item.title,style=MaterialTheme.typography.titleLarge);Text(item.subtitle,color=MaterialTheme.colorScheme.onSurfaceVariant);Text(when(item.state){"configured"->"已接入 · ${authHint(item.authHint)}";"disabled"->"维护中";else->"入口待配置"},style=MaterialTheme.typography.labelMedium,color=if(configured)tone else MaterialTheme.colorScheme.onSurfaceVariant)}
      if(configured){Column(horizontalAlignment=Alignment.CenterHorizontally){Icon(Icons.AutoMirrored.Filled.ArrowForward,"外部打开",tint=tone);Text("打开",style=MaterialTheme.typography.labelSmall,color=tone)}}
    }
  }
}

private fun authHint(value:String)=when(value){"shadow_identity"->"使用 Shadow Identity 登录";"public"->"公开项目";else->"由项目独立登录"}
private fun projectUrl(item:ProjectLinkItem):String?=(if(item.launchMode=="app_link")item.appLinkUrl?:item.webFallbackUrl else item.appLinkUrl)?.takeIf{runCatching{Uri.parse(it).scheme=="https"}.getOrDefault(false)}
private fun launchProject(context:android.content.Context,item:ProjectLinkItem):Boolean{val appLink=item.appLinkUrl?.takeIf{Uri.parse(it).scheme=="https"};if(item.launchMode=="app_link"&&appLink!=null&&item.androidPackage!=null){try{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(appLink)).setPackage(item.androidPackage));return true}catch(_:ActivityNotFoundException){}};val fallback=item.webFallbackUrl?:appLink?:return false;return runCatching{CustomTabsIntent.Builder().build().launchUrl(context,Uri.parse(fallback));true}.getOrElse{runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(fallback)));true}.getOrDefault(false)}}
